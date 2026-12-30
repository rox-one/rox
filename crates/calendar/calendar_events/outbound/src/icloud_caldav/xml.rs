//! Strict bounded DAV XML parser. Never resolves a DTD or external entity.
use super::{CalDavError, MAX_RESPONSE};
use quick_xml::{events::Event, name::ResolveResult, reader::NsReader};

pub(super) const DAV: &[u8] = b"DAV:";
pub(super) const CALDAV: &[u8] = b"urn:ietf:params:xml:ns:caldav";
const MAX_DEPTH: usize = 32;
const MAX_NODES: usize = 60_000;

pub(super) struct Node {
    pub ns: Vec<u8>,
    pub name: Vec<u8>,
    pub text: String,
    pub children: Vec<Node>,
}
impl Node {
    pub fn is(&self, ns: &[u8], name: &[u8]) -> bool {
        self.ns == ns && self.name == name
    }
    pub fn child(&self, ns: &[u8], name: &[u8]) -> Option<&Node> {
        self.children.iter().find(|n| n.is(ns, name))
    }
    pub fn children_named<'a>(
        &'a self,
        ns: &'a [u8],
        name: &'a [u8],
    ) -> impl Iterator<Item = &'a Node> {
        self.children.iter().filter(move |n| n.is(ns, name))
    }
}
fn namespace(ns: ResolveResult<'_>) -> Result<Vec<u8>, CalDavError> {
    match ns {
        ResolveResult::Bound(n) => Ok(n.as_ref().to_vec()),
        ResolveResult::Unbound => Ok(Vec::new()),
        ResolveResult::Unknown(_) => Err(CalDavError::InvalidResponse),
    }
}
fn append(node: Node, stack: &mut [Node], root: &mut Option<Node>) -> Result<(), CalDavError> {
    if let Some(parent) = stack.last_mut() {
        parent.children.push(node);
        Ok(())
    } else if root.is_none() {
        *root = Some(node);
        Ok(())
    } else {
        Err(CalDavError::InvalidResponse)
    }
}
pub(super) fn parse(bytes: &[u8]) -> Result<Node, CalDavError> {
    if bytes.len() > MAX_RESPONSE {
        return Err(CalDavError::TooLarge);
    }
    let text = std::str::from_utf8(bytes).map_err(|_| CalDavError::InvalidResponse)?;
    let mut reader = NsReader::from_str(text);
    reader.config_mut().check_end_names = true;
    let mut stack: Vec<Node> = Vec::new();
    let mut root = None;
    let mut count = 0usize;
    loop {
        let (ns, event) = reader
            .read_resolved_event()
            .map_err(|_| CalDavError::InvalidResponse)?;
        match event {
            Event::Start(e) => {
                count += 1;
                if count > MAX_NODES || stack.len() >= MAX_DEPTH {
                    return Err(CalDavError::TooLarge);
                }
                stack.push(Node {
                    ns: namespace(ns)?,
                    name: e.local_name().as_ref().to_vec(),
                    text: String::new(),
                    children: Vec::new(),
                });
            }
            Event::Empty(e) => {
                count += 1;
                if count > MAX_NODES || stack.len() >= MAX_DEPTH {
                    return Err(CalDavError::TooLarge);
                }
                append(
                    Node {
                        ns: namespace(ns)?,
                        name: e.local_name().as_ref().to_vec(),
                        text: String::new(),
                        children: Vec::new(),
                    },
                    &mut stack,
                    &mut root,
                )?;
            }
            Event::End(_) => {
                let node = stack.pop().ok_or(CalDavError::InvalidResponse)?;
                append(node, &mut stack, &mut root)?;
            }
            Event::Text(t) => {
                let value = t.decode().map_err(|_| CalDavError::InvalidResponse)?;
                if let Some(node) = stack.last_mut() {
                    node.text.push_str(&value)
                } else if !value.trim().is_empty() {
                    return Err(CalDavError::InvalidResponse);
                }
            }
            Event::CData(t) => {
                let value = t.decode().map_err(|_| CalDavError::InvalidResponse)?;
                stack
                    .last_mut()
                    .ok_or(CalDavError::InvalidResponse)?
                    .text
                    .push_str(&value);
            }
            Event::GeneralRef(r) => {
                let ch = if let Some(ch) = r
                    .resolve_char_ref()
                    .map_err(|_| CalDavError::InvalidResponse)?
                {
                    ch
                } else {
                    match r.as_ref() {
                        b"amp" => '&',
                        b"lt" => '<',
                        b"gt" => '>',
                        b"apos" => '\'',
                        b"quot" => '"',
                        _ => return Err(CalDavError::InvalidResponse),
                    }
                };
                if ch.is_control() && !matches!(ch, '\n' | '\r' | '\t') {
                    return Err(CalDavError::InvalidResponse);
                }
                stack
                    .last_mut()
                    .ok_or(CalDavError::InvalidResponse)?
                    .text
                    .push(ch);
            }
            Event::DocType(_) | Event::PI(_) => return Err(CalDavError::InvalidResponse),
            Event::Decl(_) | Event::Comment(_) => {}
            Event::Eof => {
                if !stack.is_empty() {
                    return Err(CalDavError::InvalidResponse);
                }
                break;
            }
        }
    }
    let root = root.ok_or(CalDavError::InvalidResponse)?;
    if !root.is(DAV, b"multistatus") {
        return Err(CalDavError::InvalidResponse);
    }
    Ok(root)
}
fn success(status: &Node) -> bool {
    let mut pieces = status.text.split_whitespace();
    matches!(pieces.next(), Some("HTTP/1.1" | "HTTP/2" | "HTTP/1.0"))
        && pieces.next() == Some("200")
}
/// Only successful propstats deliver property values. Explicit non-success
/// response status is an incomplete resource, not a deletion signal.
pub(super) fn successful_properties(response: &Node) -> Result<Vec<&Node>, CalDavError> {
    if response.child(DAV, b"status").is_some_and(|s| !success(s)) {
        return Err(CalDavError::Incomplete);
    }
    let mut properties = Vec::new();
    for propstat in response.children_named(DAV, b"propstat") {
        let status = propstat
            .child(DAV, b"status")
            .ok_or(CalDavError::InvalidResponse)?;
        if success(status) {
            let prop = propstat
                .child(DAV, b"prop")
                .ok_or(CalDavError::InvalidResponse)?;
            properties.extend(prop.children.iter());
        }
    }
    if properties.is_empty() {
        return Err(CalDavError::Incomplete);
    }
    Ok(properties)
}
pub(super) fn property<'a>(props: &[&'a Node], ns: &[u8], name: &[u8]) -> Option<&'a Node> {
    props.iter().copied().find(|n| n.is(ns, name))
}
