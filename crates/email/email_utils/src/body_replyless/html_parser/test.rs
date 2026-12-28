use super::elements_holding_header;
use crate::body_replyless::constants::ANY_ELEMENT_SELECTOR;
use crate::bounded_html;
use proptest::prelude::*;
use regex::Regex;
use std::collections::HashSet;
use std::sync::LazyLock;

/// What an element's text must match to hold a header, asked of each element
/// on its own: the plain statement of what the one pass finds.
static HEADER: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?is)From:.*(Sent:|Date:).*To:.*Subject:").expect("static regex is valid")
});

/// Markup that nests, misnests and splits header labels between nodes.
const PARTS: &[&str] = &[
    "<div>",
    "</div>",
    "<div style='border-top:1px'>",
    "<p>",
    "</p>",
    "<b>",
    "</b>",
    "<table><tr><td>",
    "<table>",
    "</table>",
    "<template>",
    "</template>",
    "<!-- From: Sent: To: Subject: -->",
    "<style>From:</style>",
    "From:",
    "from: a",
    "Sent:",
    "\u{17f}ent:",
    "Date:",
    "To:",
    "to: b",
    "Subject:",
    "Fr",
    "om:",
    "Sub",
    "ject:",
    "text ",
    "\u{e9}",
];

proptest! {
    #![proptest_config(ProptestConfig { cases: 2_000, ..ProptestConfig::default() })]

    #[test]
    fn one_pass_finds_the_elements_whose_own_text_holds_a_header(
        parts in prop::collection::vec(prop::sample::select(PARTS), 0..60)
    ) {
        let document = bounded_html::parse_document(&parts.concat()).html;
        let attached: HashSet<_> = document.tree.root().descendants().map(|node| node.id()).collect();
        let expected: HashSet<_> = document
            .select(&ANY_ELEMENT_SELECTOR)
            .filter(|element| attached.contains(&element.id()))
            .filter(|element| HEADER.is_match(&element.text().collect::<String>()))
            .map(|element| element.id())
            .collect();

        prop_assert_eq!(elements_holding_header(&document), expected);
    }
}
