//! Read-only iCloud CalDAV transport. Fixed Apple HTTPS hosts, no redirects,
//! no caller-provided endpoints, no provider bodies or credentials in errors.
use super::icloud_connection::ICloudCredentials;
use chrono::{DateTime, Utc};
use reqwest::{Client, Method, StatusCode};
use std::{collections::HashSet, time::Duration};
use url::Url;
mod xml;
use xml::{CALDAV, DAV, Node, property, successful_properties};
const ORIGIN: &str = "https://caldav.icloud.com/";
pub(super) const MAX_RESPONSE: usize = 8 * 1024 * 1024;
const MAX_RESOURCES: usize = 10_000;
const MULTIGET_LIMIT: usize = 100;

/// Transport failures never include credentials, hrefs or remote response bodies.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CalDavError {
    /// Refused HTTPS host, URL or path.
    UnsafeEndpoint,
    /// Provider returned unauthorized (owner must reconnect).
    ReauthRequired,
    /// Temporary network/provider failure.
    Unavailable,
    /// Bad or unexpected DAV XML.
    InvalidResponse,
    /// Incomplete multistatus: no deletion or cursor advancement is valid.
    Incomplete,
    /// Hard resource or response limit.
    TooLarge,
    /// Invalid requested time window or resource list.
    InvalidRequest,
}
impl std::fmt::Display for CalDavError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::UnsafeEndpoint => "Unsafe iCloud calendar endpoint",
            Self::ReauthRequired => "iCloud calendar requires reauthorization",
            Self::Unavailable => "iCloud calendar temporarily unavailable",
            Self::InvalidResponse => "Invalid iCloud CalDAV response",
            Self::Incomplete => "Incomplete iCloud CalDAV response",
            Self::TooLarge => "iCloud calendar response limit reached",
            Self::InvalidRequest => "Invalid iCloud calendar request",
        })
    }
}
impl std::error::Error for CalDavError {}
/// A URL admitted only by the fixed iCloud endpoint policy, never a generic URL.
#[derive(Clone, PartialEq, Eq, Hash)]
pub struct ICloudEndpoint(Url);
impl std::fmt::Debug for ICloudEndpoint {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("ICloudEndpoint([REDACTED])")
    }
}
impl ICloudEndpoint {
    /// Known discovery origin (no DAV URL from the browser).
    pub fn discovery() -> Self {
        Self(Url::parse(ORIGIN).expect("fixed URL"))
    }
    /// Resolve a provider DAV href; absolute href must be an exact Apple shard.
    pub fn resolve(&self, href: &str) -> Result<Self, CalDavError> {
        if href.is_empty()
            || href.len() > 4096
            || href.chars().any(|c| c.is_control() || c.is_whitespace())
            || href.contains('\\')
            || href.starts_with("//")
        {
            return Err(CalDavError::UnsafeEndpoint);
        }
        let parsed = if href.starts_with('/') {
            self.0.join(href)
        } else if href.starts_with("https://") {
            Url::parse(href)
        } else {
            return Err(CalDavError::UnsafeEndpoint);
        };
        Self::validated(parsed.map_err(|_| CalDavError::UnsafeEndpoint)?)
    }
    fn validated(url: Url) -> Result<Self, CalDavError> {
        let host = url.host_str().ok_or(CalDavError::UnsafeEndpoint)?;
        let shard = host
            .strip_prefix('p')
            .and_then(|s| s.strip_suffix("-caldav.icloud.com"))
            .is_some_and(|s| {
                !s.is_empty() && s.len() <= 3 && s.bytes().all(|b| b.is_ascii_digit())
            });
        if url.scheme() != "https"
            || (host != "caldav.icloud.com" && !shard)
            || url.port_or_known_default() != Some(443)
            || !url.username().is_empty()
            || url.password().is_some()
            || url.query().is_some()
            || url.fragment().is_some()
        {
            return Err(CalDavError::UnsafeEndpoint);
        }
        Ok(Self(url))
    }
    /// Restore a persisted provider href by repeating the fixed endpoint policy.
    pub fn from_server_href(href: &str) -> Result<Self, CalDavError> {
        if !href.starts_with("https://") {
            return Err(CalDavError::UnsafeEndpoint);
        }
        Self::discovery().resolve(href)
    }
    /// Persistable validated server href. Contains account path; never log it.
    pub fn href(&self) -> &str {
        self.0.as_str()
    }
    pub(crate) fn member(&self, other: &Self) -> bool {
        self.0.origin() == other.0.origin()
            && self.0.path().ends_with('/')
            && other.0.path().starts_with(self.0.path())
            && other.0.path() != self.0.path()
    }
}
/// Explicit successful DAV current-user-privilege-set. Missing properties
/// are read-only; a subscription must never be treated as writable by name.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct CalendarPrivileges {
    /// Add a new collection member (DAV:bind or aggregate write/all).
    pub can_create: bool,
    /// Change content (DAV:write-content or aggregate write/all).
    pub can_update: bool,
    /// Remove a member URL (DAV:unbind or aggregate write/all).
    pub can_delete: bool,
}
fn privileges(props: &[&Node]) -> CalendarPrivileges {
    let Some(set) = property(props, DAV, b"current-user-privilege-set") else {
        return CalendarPrivileges::default();
    };
    let includes = |name: &[u8]| {
        set.children_named(DAV, b"privilege")
            .any(|p| p.child(DAV, name).is_some())
    };
    let aggregate = includes(b"all") || includes(b"write");
    CalendarPrivileges {
        can_create: aggregate || includes(b"bind"),
        can_update: aggregate || includes(b"write-content"),
        can_delete: aggregate || includes(b"unbind"),
    }
}
/// Calendar collection discovered by the verified principal.
pub struct DiscoveredCalendar {
    /// Validated collection URL.
    pub collection: ICloudEndpoint,
    /// Provider display name; treat as untrusted text.
    pub display_name: String,
    /// Provider-confirmed privileges, not guessed from ownership.
    pub privileges: CalendarPrivileges,
}
/// Verified principal, calendar home and discoverable collections.
pub struct DiscoveredAccount {
    /// Stable DAV principal URL; bind on reconnect before replacing credentials.
    pub principal: ICloudEndpoint,
    /// Calendar home belonging to this principal.
    pub home: ICloudEndpoint,
    /// Calendars, not selected automatically.
    pub calendars: Vec<DiscoveredCalendar>,
}
/// Exact provider object and ETag, raw iCalendar retained for later projection.
pub struct CalendarResource {
    /// Validated resource URL within the requested calendar.
    pub href: ICloudEndpoint,
    /// Provider's ETag, including surrounding quotes.
    pub etag: String,
    /// Raw ICS; no recurrence interpretation or unknown property loss here.
    pub ical: String,
}
/// iCloud-only HTTP client. It has no general-purpose request or mutation API.
pub struct ICloudCalDav {
    client: Client,
}
impl ICloudCalDav {
    /// Build a client with fixed timeouts, no redirects and no system proxy.
    pub fn new() -> Result<Self, CalDavError> {
        let client = Client::builder()
            .https_only(true)
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .retry(reqwest::retry::never())
            .connect_timeout(Duration::from_secs(8))
            .timeout(Duration::from_secs(30))
            .build()
            .map_err(|_| CalDavError::Unavailable)?;
        Ok(Self { client })
    }
    async fn request(
        &self,
        kind: &str,
        url: &ICloudEndpoint,
        depth: &str,
        body: String,
        auth: &ICloudCredentials,
    ) -> Result<Node, CalDavError> {
        // Re-validate immediately before attaching Basic auth. No redirects (even
        // Apple redirects are refused; authenticated discovery follows DAV hrefs).
        let url = ICloudEndpoint::validated(url.0.clone())?;
        let method =
            Method::from_bytes(kind.as_bytes()).map_err(|_| CalDavError::InvalidRequest)?;
        let mut response = self
            .client
            .request(method, url.0)
            .header("Depth", depth)
            .header("Content-Type", "application/xml; charset=utf-8")
            .header("Accept", "application/xml,text/xml")
            .basic_auth(auth.login(), Some(auth.password().expose()))
            .body(body)
            .send()
            .await
            .map_err(|_| CalDavError::Unavailable)?;
        if response.status() == StatusCode::UNAUTHORIZED {
            return Err(CalDavError::ReauthRequired);
        }
        if response.status() != StatusCode::MULTI_STATUS {
            return Err(CalDavError::Unavailable);
        }
        if response
            .content_length()
            .is_some_and(|n| n > MAX_RESPONSE as u64)
        {
            return Err(CalDavError::TooLarge);
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| CalDavError::Unavailable)?
        {
            if chunk.len() > MAX_RESPONSE.saturating_sub(bytes.len()) {
                return Err(CalDavError::TooLarge);
            }
            bytes.extend_from_slice(&chunk);
        }
        xml::parse(&bytes)
    }
    /// PROPFIND the authenticated principal, calendar home, then list collections.
    pub async fn discover(
        &self,
        auth: &ICloudCredentials,
    ) -> Result<DiscoveredAccount, CalDavError> {
        let origin = ICloudEndpoint::discovery();
        let principal_response=self.request("PROPFIND",&origin,"0",r#"<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>"#.into(),auth).await?;
        let principal =
            principal_href(&origin, &principal_response, DAV, b"current-user-principal")?;
        let home_response=self.request("PROPFIND",&principal,"0",r#"<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>"#.into(),auth).await?;
        let home = principal_href(&principal, &home_response, CALDAV, b"calendar-home-set")?;
        let calendars_response=self.request("PROPFIND",&home,"1",r#"<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:resourcetype/><d:displayname/><d:current-user-privilege-set/></d:prop></d:propfind>"#.into(),auth).await?;
        let calendars = collections(&home, &calendars_response)?;
        Ok(DiscoveredAccount {
            principal,
            home,
            calendars,
        })
    }
    /// Recheck current DAV privilege set for the exact resource before a
    /// conditional mutation. A missing privilege set remains read-only.
    pub async fn current_privileges(
        &self,
        endpoint: &ICloudEndpoint,
        auth: &ICloudCredentials,
    ) -> Result<CalendarPrivileges, CalDavError> {
        let root=self.request("PROPFIND",endpoint,"0",r#"<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-privilege-set/></d:prop></d:propfind>"#.into(),auth).await?;
        let mut responses = root.children_named(DAV, b"response");
        let response = responses.next().ok_or(CalDavError::Incomplete)?;
        if responses.next().is_some() {
            return Err(CalDavError::InvalidResponse);
        }
        let href = endpoint.resolve(
            response
                .child(DAV, b"href")
                .ok_or(CalDavError::Incomplete)?
                .text
                .trim(),
        )?;
        if &href != endpoint {
            return Err(CalDavError::InvalidResponse);
        }
        Ok(privileges(&successful_properties(response)?))
    }

    /// Bounded calendar-query with ETag and unmodified ICS. A caller must treat
    /// absence as unknown (including partial time coverage), never delete rows
    /// or advance a durable cursor based only on this method.
    pub async fn query(
        &self,
        collection: &ICloudEndpoint,
        start: DateTime<Utc>,
        end: DateTime<Utc>,
        auth: &ICloudCredentials,
    ) -> Result<Vec<CalendarResource>, CalDavError> {
        if end <= start
            || end - start > chrono::Duration::days(366)
            || !collection.0.path().ends_with('/')
        {
            return Err(CalDavError::InvalidRequest);
        }
        let body = format!(
            r#"<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="{}" end="{}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>"#,
            start.format("%Y%m%dT%H%M%SZ"),
            end.format("%Y%m%dT%H%M%SZ")
        );
        resources(
            collection,
            &self.request("REPORT", collection, "1", body, auth).await?,
        )
    }
    /// Bounded multiget of known objects only. Missing objects or property
    /// failures return an incomplete error, never a deletion marker.
    pub async fn multiget(
        &self,
        collection: &ICloudEndpoint,
        hrefs: &[ICloudEndpoint],
        auth: &ICloudCredentials,
    ) -> Result<Vec<CalendarResource>, CalDavError> {
        if hrefs.is_empty()
            || hrefs.len() > MULTIGET_LIMIT
            || hrefs.iter().any(|h| !collection.member(h))
        {
            return Err(CalDavError::InvalidRequest);
        }
        let expected: HashSet<_> = hrefs.iter().cloned().collect();
        if expected.len() != hrefs.len() {
            return Err(CalDavError::InvalidRequest);
        }
        let mut body=r#"<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop>"#.to_string();
        for h in hrefs {
            body.push_str("<d:href>");
            body.push_str(&quick_xml::escape::escape(h.0.path()));
            body.push_str("</d:href>")
        }
        body.push_str("</c:calendar-multiget>");
        let found = resources(
            collection,
            &self.request("REPORT", collection, "1", body, auth).await?,
        )?;
        let actual: HashSet<_> = found.iter().map(|r| r.href.clone()).collect();
        if actual != expected {
            return Err(CalDavError::Incomplete);
        }
        Ok(found)
    }
}
fn principal_href(
    base: &ICloudEndpoint,
    root: &Node,
    ns: &[u8],
    name: &[u8],
) -> Result<ICloudEndpoint, CalDavError> {
    let mut responses = root.children_named(DAV, b"response");
    let response = responses.next().ok_or(CalDavError::Incomplete)?;
    if responses.next().is_some() {
        return Err(CalDavError::InvalidResponse);
    }
    let props = successful_properties(response)?;
    let href = property(&props, ns, name)
        .and_then(|n| n.child(DAV, b"href"))
        .ok_or(CalDavError::Incomplete)?;
    base.resolve(href.text.trim())
}
fn collections(home: &ICloudEndpoint, root: &Node) -> Result<Vec<DiscoveredCalendar>, CalDavError> {
    let mut result = Vec::new();
    let mut seen = HashSet::new();
    for response in root.children_named(DAV, b"response") {
        let props = successful_properties(response)?;
        let ty = property(&props, DAV, b"resourcetype").ok_or(CalDavError::Incomplete)?;
        if ty.child(CALDAV, b"calendar").is_none() {
            continue;
        }
        let href = home.resolve(
            response
                .child(DAV, b"href")
                .ok_or(CalDavError::Incomplete)?
                .text
                .trim(),
        )?;
        if !home.member(&href) || !href.0.path().ends_with('/') || !seen.insert(href.clone()) {
            return Err(CalDavError::InvalidResponse);
        }
        let display = property(&props, DAV, b"displayname")
            .map(|n| n.text.as_str())
            .unwrap_or("Calendar");
        if display.len() > 4096 || result.len() >= MAX_RESOURCES {
            return Err(CalDavError::TooLarge);
        }
        result.push(DiscoveredCalendar {
            collection: href,
            display_name: display.into(),
            privileges: privileges(&props),
        });
    }
    Ok(result)
}
fn resources(
    collection: &ICloudEndpoint,
    root: &Node,
) -> Result<Vec<CalendarResource>, CalDavError> {
    let mut result = Vec::new();
    let mut seen = HashSet::new();
    for response in root.children_named(DAV, b"response") {
        let props = successful_properties(response)?;
        let href = collection.resolve(
            response
                .child(DAV, b"href")
                .ok_or(CalDavError::Incomplete)?
                .text
                .trim(),
        )?;
        if !collection.member(&href) || !seen.insert(href.clone()) {
            return Err(CalDavError::InvalidResponse);
        }
        let etag = property(&props, DAV, b"getetag")
            .ok_or(CalDavError::Incomplete)?
            .text
            .trim();
        let data = &property(&props, CALDAV, b"calendar-data")
            .ok_or(CalDavError::Incomplete)?
            .text;
        if etag.is_empty()
            || etag.len() > 1024
            || etag.chars().any(char::is_control)
            || data.is_empty()
        {
            return Err(CalDavError::Incomplete);
        }
        if result.len() >= MAX_RESOURCES {
            return Err(CalDavError::TooLarge);
        }
        result.push(CalendarResource {
            href,
            etag: etag.into(),
            ical: data.clone(),
        });
    }
    Ok(result)
}

/// A bounded, authenticated read of one cached member. Only explicit provider
/// 404/410 is evidence of absence; report omission is never enough.
pub(crate) enum CachedResourcePresence {
    Present(CalendarResource),
    Missing,
}
fn missing_status(status: StatusCode) -> Result<bool, CalDavError> {
    match status {
        StatusCode::NOT_FOUND | StatusCode::GONE => Ok(true),
        StatusCode::OK => Ok(false),
        StatusCode::UNAUTHORIZED => Err(CalDavError::ReauthRequired),
        _ => Err(CalDavError::Unavailable),
    }
}
impl ICloudCalDav {
    pub(crate) async fn inspect_cached_resource(
        &self,
        collection: &ICloudEndpoint,
        resource: &ICloudEndpoint,
        auth: &ICloudCredentials,
    ) -> Result<CachedResourcePresence, CalDavError> {
        if !collection.member(resource) {
            return Err(CalDavError::UnsafeEndpoint);
        }
        let url = ICloudEndpoint::validated(resource.0.clone())?;
        let mut response = self
            .client
            .get(url.0)
            .timeout(Duration::from_secs(8))
            .basic_auth(auth.login(), Some(auth.password().expose()))
            .send()
            .await
            .map_err(|_| CalDavError::Unavailable)?;
        if missing_status(response.status())? {
            return Ok(CachedResourcePresence::Missing);
        }
        let etag = response
            .headers()
            .get(reqwest::header::ETAG)
            .and_then(|v| v.to_str().ok())
            .filter(|v| !v.is_empty() && v.len() <= 1024 && !v.chars().any(char::is_control))
            .ok_or(CalDavError::Incomplete)?
            .to_owned();
        // Six rechecks per cycle, at most 1MiB each. Larger objects remain pending.
        const MAX_RECHECK_BYTES: usize = 1024 * 1024;
        if response
            .content_length()
            .is_some_and(|n| n > MAX_RECHECK_BYTES as u64)
        {
            return Err(CalDavError::TooLarge);
        }
        let mut bytes = Vec::new();
        while let Some(chunk) = response
            .chunk()
            .await
            .map_err(|_| CalDavError::Unavailable)?
        {
            if chunk.len() > MAX_RECHECK_BYTES.saturating_sub(bytes.len()) {
                return Err(CalDavError::TooLarge);
            }
            bytes.extend_from_slice(&chunk);
        }
        let ical = String::from_utf8(bytes).map_err(|_| CalDavError::InvalidResponse)?;
        if !ical.lines().next().is_some_and(|line| {
            line.trim_start_matches('\u{feff}')
                .eq_ignore_ascii_case("BEGIN:VCALENDAR")
        }) {
            return Err(CalDavError::InvalidResponse);
        }
        Ok(CachedResourcePresence::Present(CalendarResource {
            href: resource.clone(),
            etag,
            ical,
        }))
    }
}

#[cfg(test)]
mod test;

/// Conditional simple-event write plans and transport; never composed by read-only host.
#[cfg(feature = "icloud-write")]
pub mod writes;
