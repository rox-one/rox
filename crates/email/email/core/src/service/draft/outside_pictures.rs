//! A draft a program writes keeps no picture from another site.
//!
//! The composer loads a draft's pictures as it opens. In a draft an agent, a
//! routine or an artifact's page wrote, a picture from another site becomes a
//! link to it, so it loads only when the person follows the link.

#[cfg(test)]
mod test;

use lol_html::html_content::ContentType;
use lol_html::{HtmlRewriter, Settings, element};
use rootcause::Report;
use service_urls::{StaticFileHosts, Url};
use std::collections::HashSet;

/// The composer rebuilds an embedded HTML block from this attribute, so what
/// it holds is markup the rest of the body does not show.
const EMBEDDED_HTML: &str = "data-html";

/// The pictures, styles and embedded blocks a stored draft already has.
#[derive(Default)]
struct Kept {
    pictures: HashSet<String>,
    styles: HashSet<String>,
    embedded: HashSet<String>,
}

fn decoded(value: &str) -> String {
    html_escape::decode_html_entities(value).into_owned()
}

impl Kept {
    fn from_body(html: &str) -> Result<Self, Report> {
        let mut kept = Self::default();
        let mut rewriter = HtmlRewriter::new(
            Settings {
                element_content_handlers: vec![element!("*", |el| {
                    if el.tag_name() == "img"
                        && let Some(src) = el.get_attribute("src")
                    {
                        kept.pictures.insert(decoded(&src));
                    }
                    if let Some(style) = el.get_attribute("style") {
                        kept.styles.insert(decoded(&style));
                    }
                    if let Some(embedded) = el.get_attribute(EMBEDDED_HTML) {
                        kept.embedded.insert(decoded(&embedded));
                    }
                    Ok(())
                })],
                ..Settings::default()
            },
            |_: &[u8]| {},
        );
        rewriter.write(html.as_bytes())?;
        rewriter.end()?;
        Ok(kept)
    }
}

/// `style` without the declarations that name an address. An escape can spell
/// a function's name, so a value with a backslash goes too.
fn without_addresses(style: &str) -> String {
    style
        .split(';')
        .filter(|declaration| {
            let declaration = declaration.to_ascii_lowercase();
            declaration.contains(':')
                && !["url(", "image-set(", "src(", "\\"]
                    .iter()
                    .any(|loads| declaration.contains(loads))
        })
        .collect::<Vec<_>>()
        .join(";")
}

/// What a person reads where the picture was: its description, else its site.
fn label(alt: Option<String>, address: Option<&Url>) -> String {
    alt.map(|alt| decoded(&alt).trim().to_owned())
        .filter(|alt| !alt.is_empty())
        .or_else(|| address.and_then(Url::host_str).map(str::to_owned))
        .unwrap_or_default()
}

/// `html`, a sanitized body, with each picture from another site turned into a
/// link. Pictures attached to the message (`cid:`), files uploaded to Rox and
/// whatever `stored`, the draft's body before this save, already has stay.
pub(super) fn link_outside_pictures(
    html: &str,
    stored: Option<&str>,
    uploads: &StaticFileHosts,
) -> Result<String, Report> {
    let kept = stored.map(Kept::from_body).transpose()?.unwrap_or_default();
    let stays = |src: &str| {
        kept.pictures.contains(src)
            || Url::parse(src)
                .is_ok_and(|address| address.scheme() == "cid" || uploads.serve(&address))
    };

    let mut output = Vec::with_capacity(html.len());
    let mut rewriter = HtmlRewriter::new(
        Settings {
            element_content_handlers: vec![
                // A link cannot hold another one, so a linked picture leaves
                // its text to the link it is in.
                element!("a img[src]", |el| {
                    let src = decoded(&el.get_attribute("src").unwrap_or_default());
                    if !stays(&src) {
                        let label = label(el.get_attribute("alt"), Url::parse(&src).ok().as_ref());
                        el.replace(&label, ContentType::Text);
                    }
                    Ok(())
                }),
                element!("img[src]", |el| {
                    let src = decoded(&el.get_attribute("src").unwrap_or_default());
                    if el.removed() || stays(&src) {
                        return Ok(());
                    }
                    let address = Url::parse(&src).ok();
                    let label = label(el.get_attribute("alt"), address.as_ref());
                    match address.filter(|address| matches!(address.scheme(), "http" | "https")) {
                        Some(address) => el.replace(
                            &format!(
                                r#"<a href="{}" rel="noopener noreferrer">{}</a>"#,
                                html_escape::encode_double_quoted_attribute(address.as_str()),
                                html_escape::encode_text(&label),
                            ),
                            ContentType::Html,
                        ),
                        None => el.replace(&label, ContentType::Text),
                    }
                    Ok(())
                }),
                element!("[style]", |el| {
                    let style = decoded(&el.get_attribute("style").unwrap_or_default());
                    let inert = without_addresses(&style);
                    if !kept.styles.contains(&style) && inert != style {
                        el.set_attribute("style", &inert)?;
                    }
                    Ok(())
                }),
                element!("[data-html]", |el| {
                    let embedded = decoded(&el.get_attribute(EMBEDDED_HTML).unwrap_or_default());
                    if !kept.embedded.contains(&embedded) {
                        el.remove_attribute(EMBEDDED_HTML);
                    }
                    Ok(())
                }),
            ],
            ..Settings::default()
        },
        |chunk: &[u8]| output.extend_from_slice(chunk),
    );
    rewriter.write(html.as_bytes())?;
    rewriter.end()?;
    Ok(String::from_utf8(output)?)
}
