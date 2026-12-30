use super::*;
use crate::models::{CaptureSource, CreateKbRecordCommand};
use flate2::{Compression, write::ZlibEncoder};
use std::io::Write as _;

fn compressed(content: &[u8]) -> Vec<u8> {
    let mut encoder = ZlibEncoder::new(Vec::new(), Compression::default());
    encoder.write_all(content).unwrap();
    let mut stream = b"1 0 obj\n<< /Filter /FlateDecode >>\nstream\n".to_vec();
    stream.extend_from_slice(&encoder.finish().unwrap());
    stream.extend_from_slice(b"\nendstream\nendobj\n");
    stream
}

#[test]
fn extracts_rfc5322_eml_headers_and_body_and_mentions() {
    let raw_eml = "\
From: sender@example.com\r\n\
To: team@example.com\r\n\
Subject: Quarterly Vector Index Notes\r\n\
Date: Fri, 12 Dec 2026 10:00:00 +0000\r\n\
Message-ID: <msg-123@example.com>\r\n\
Content-Type: text/plain; charset=utf-8\r\n\
\r\n\
Please review rox://kb/01950000-0000-7000-8000-000000000001 and <m-document-mention id=\"01950000-0000-7000-8000-000000000002\"></m-document-mention>.\r\n";

    let cmd = CreateKbRecordCommand {
        document_id: None,
        title: None,
        file_name: Some("notes.eml".to_string()),
        file_type: None,
        content: None,
        html: None,
        content_base64: None,
        raw_eml: Some(raw_eml.to_string()),
        subject: None,
        from: None,
        to: None,
        source_url: None,
        capture_source: Some(CaptureSource::MailForward),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    };

    let extracted = extract_payload(&cmd).expect("eml should extract");
    assert_eq!(extracted.file_type, "eml");
    assert_eq!(extracted.name, "notes.eml");
    assert!(
        extracted
            .extracted_text
            .contains("Quarterly Vector Index Notes")
    );
    assert!(extracted.extracted_text.contains("sender@example.com"));
    assert_eq!(
        extracted.mentioned_document_ids,
        vec![
            "01950000-0000-7000-8000-000000000002",
            "01950000-0000-7000-8000-000000000001"
        ]
    );
    let eml = extracted
        .source_meta
        .get("eml")
        .expect("eml metadata should exist");
    assert_eq!(eml["subject"], "Quarterly Vector Index Notes");
    assert_eq!(eml["from"], "sender@example.com");
}

#[test]
fn extracts_pdf_literal_text_and_png_dimensions() {
    let minimal_pdf = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\nBT (Vector Search Benchmark) Tj ET\n%%EOF";
    let pdf_cmd = CreateKbRecordCommand {
        document_id: None,
        title: Some("paper.pdf".to_string()),
        file_name: None,
        file_type: Some("pdf".to_string()),
        content: None,
        html: None,
        content_base64: Some(BASE64_STANDARD.encode(minimal_pdf)),
        raw_eml: None,
        subject: None,
        from: None,
        to: None,
        source_url: None,
        capture_source: Some(CaptureSource::DragDrop),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    };
    let extracted_pdf = extract_payload(&pdf_cmd).expect("pdf should extract");
    assert_eq!(extracted_pdf.file_type, "pdf");
    assert!(
        extracted_pdf
            .extracted_text
            .contains("Vector Search Benchmark")
    );

    let mut png_bytes = vec![137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13];
    png_bytes.extend_from_slice(b"IHDR");
    png_bytes.extend_from_slice(&1280u32.to_be_bytes());
    png_bytes.extend_from_slice(&720u32.to_be_bytes());
    let png_cmd = CreateKbRecordCommand {
        document_id: None,
        title: Some("diagram.png".to_string()),
        file_name: None,
        file_type: Some("png".to_string()),
        content: None,
        html: None,
        content_base64: Some(BASE64_STANDARD.encode(&png_bytes)),
        raw_eml: None,
        subject: None,
        from: None,
        to: None,
        source_url: None,
        capture_source: Some(CaptureSource::DragDrop),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    };
    let extracted_png = extract_payload(&png_cmd).expect("png should extract");
    assert_eq!(extracted_png.source_meta["width"], 1280);
    assert_eq!(extracted_png.source_meta["height"], 720);
}

#[test]
fn strips_html_for_web_clipper_and_rejects_legacy_uris() {
    let cmd = CreateKbRecordCommand {
        document_id: None,
        title: Some("Clipped Article".to_string()),
        file_name: None,
        file_type: Some("md".to_string()),
        content: None,
        html: Some("<h1>Clean Room</h1><p>HNSW &amp; GIN</p>".to_string()),
        content_base64: None,
        raw_eml: None,
        subject: None,
        from: None,
        to: None,
        source_url: Some("https://example.com/article".to_string()),
        capture_source: Some(CaptureSource::WebClipper),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    };
    let extracted = extract_payload(&cmd).expect("html should extract");
    assert_eq!(extracted.extracted_text, "Clean Room HNSW & GIN");
    assert_eq!(
        crate::models::parse_kb_record_id("rox://kb/abc-123").unwrap(),
        "abc-123"
    );
    assert!(crate::models::parse_kb_record_id("x-devonthink-item://abc").is_err());
    assert!(crate::models::parse_kb_record_id("x-rox://kb/abc").is_err());
}

#[test]
fn handles_nested_multipart_eml_mentions_in_html_entities_and_compressed_pdf() {
    // 1. Nested multipart/mixed wrapping multipart/alternative (#14)
    let nested_eml = "\
From: sender@example.com\r\n\
Subject: Nested MIME Test\r\n\
Content-Type: multipart/mixed; boundary=\"outer\"\r\n\
\r\n\
--outer\r\n\
Content-Type: multipart/alternative; boundary=\"inner\"\r\n\
\r\n\
--inner\r\n\
Content-Type: text/plain; charset=utf-8\r\n\
\r\n\
Nested plain text body.\r\n\
--inner\r\n\
Content-Type: text/html; charset=utf-8\r\n\
\r\n\
<p>Nested HTML body</p>\r\n\
--inner--\r\n\
--outer--\r\n";

    let eml_cmd = CreateKbRecordCommand {
        document_id: None,
        title: None,
        file_name: None,
        file_type: Some("eml".into()),
        content: None,
        html: None,
        content_base64: None,
        raw_eml: Some(nested_eml.into()),
        subject: None,
        from: None,
        to: None,
        source_url: None,
        capture_source: Some(CaptureSource::MailForward),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    };
    let eml_out = extract_payload(&eml_cmd).expect("nested multipart eml");
    assert!(eml_out.extracted_text.contains("Nested plain text body."));
    assert!(!eml_out.extracted_text.contains("--inner"));

    // 2. Mentions in HTML extracted before tag stripping (#58) + single-pass &amp;lt; (#57)
    let html_cmd = CreateKbRecordCommand {
        document_id: None,
        title: None,
        file_name: None,
        file_type: Some("".into()),
        content: None,
        html: Some(
            "<p>See <m-document-mention id=\"doc-mentioned\"></m-document-mention> and &amp;lt;tag&amp;gt;</p>"
                .into(),
        ),
        content_base64: None,
        raw_eml: None,
        subject: None,
        from: None,
        to: None,
        source_url: None,
        capture_source: Some(CaptureSource::Upload),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    };
    let html_out = extract_payload(&html_cmd).expect("html extraction");
    assert_eq!(html_out.mentioned_document_ids, vec!["doc-mentioned"]);
    assert!(html_out.extracted_text.contains("&lt;tag&gt;"));
    assert!(!html_out.name.ends_with('.'));

    // 3. Compressed PDF FlateDecode stream (#93)
    let pdf_out = pdf_text(&compressed(b"BT (Compressed PDF Payload Text) Tj ET"));
    assert!(pdf_out.contains("Compressed PDF Payload Text"));

    // 4. Empty title preserved when wrapping existing document_id (#56)
    let wrap_cmd = CreateKbRecordCommand {
        document_id: Some("existing-doc-1".into()),
        title: None,
        file_name: None,
        file_type: None,
        content: Some("extra notes".into()),
        html: None,
        content_base64: None,
        raw_eml: None,
        subject: None,
        from: None,
        to: None,
        source_url: None,
        capture_source: Some(CaptureSource::Upload),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    };
    let wrap_out = extract_payload(&wrap_cmd).expect("wrap extract");
    assert_eq!(wrap_out.name, "");
    // The text is searchable but never stored over the document's own content.
    assert_eq!(wrap_out.extracted_text, "extra notes");
    assert!(wrap_out.raw_bytes.is_empty());
}

#[test]
fn enforces_payload_field_and_pdf_decompression_bounds() {
    // Oversized base64 reports MAX_KB_BASE64_LEN in chars
    let too_long_b64 = "A".repeat(crate::models::MAX_KB_BASE64_LEN + 1);
    let b64_err = extract_payload(&CreateKbRecordCommand {
        document_id: None,
        title: None,
        file_name: None,
        file_type: Some("txt".into()),
        content: None,
        html: None,
        content_base64: Some(too_long_b64),
        raw_eml: None,
        subject: None,
        from: None,
        to: None,
        source_url: None,
        capture_source: Some(CaptureSource::Upload),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    })
    .expect_err("oversized contentBase64 must fail");
    assert!(
        b64_err
            .to_string()
            .contains(&crate::models::MAX_KB_BASE64_LEN.to_string())
    );
    assert!(b64_err.to_string().contains("chars limit"));

    // Conflicting oversized raw_eml cannot bypass validation when content_base64 is valid
    let oversized_eml = "x".repeat(crate::models::MAX_KB_PAYLOAD_BYTES + 1);
    let mixed_err = extract_payload(&CreateKbRecordCommand {
        document_id: None,
        title: None,
        file_name: Some("msg.eml".into()),
        file_type: Some("eml".into()),
        content: None,
        html: None,
        content_base64: Some("aGVsbG8=".into()),
        raw_eml: Some(oversized_eml),
        subject: None,
        from: None,
        to: None,
        source_url: None,
        capture_source: Some(CaptureSource::Upload),
        database_id: None,
        group_id: None,
        tags: vec![],
        embedding: None,
        source_object_id: None,
    })
    .expect_err("oversized rawEml alongside valid contentBase64 must fail");
    assert!(mixed_err.to_string().contains("rawEml exceeds"));

    // Past the limit a font could be named that was not seen, so nothing is kept.
    let page = format!("BT ({}) Tj ET", "a".repeat(3 * 1024 * 1024));
    let text = pdf_text(&compressed(page.as_bytes()).repeat(6));
    assert_eq!(text, "");
}

#[test]
fn a_pdf_with_its_own_fonts_gives_the_text_sent_with_it_or_none() {
    // Printed by a browser: its fonts are embedded and number their glyphs themselves.
    let printed = include_bytes!("../../fixtures/printed.pdf");
    assert_eq!(pdf_text(printed), "");
    assert_eq!(
        pdf_text(&compressed(b"<< /Subtype /Type0 >> (\x01%$) Tj")),
        ""
    );
    assert_eq!(pdf_text(b"%PDF-1.4\nnot a file \0"), "");
    let page = b"BT/F1 12 Tf 72 700 Td (Hello) Tj [(Wor) -20 (ld) -250 (a) 9 (gain)]TJ ET";
    assert_eq!(pdf_text(&compressed(page)), "Hello World again");
    let accents = b"BT (don\\222t caf\\351 na\xefve) Tj (Total (net) \\0501\\051 due) Tj ET";
    assert_eq!(
        pdf_text(&compressed(accents)),
        "don\u{2019}t caf\u{e9} na\u{ef}ve Total (net) (1) due"
    );
    let uncompressed = [
        b"%PDF-1.4\n%\xe2\xe3\nstream\n".as_slice(),
        page,
        b"\nendstream",
    ];
    assert_eq!(pdf_text(&uncompressed.concat()), "Hello World again");
    // A scan: pixels that happen to have brackets, compressed or not.
    let pixels = b"q (ab) \0 BT (cd) \xff Q";
    assert_eq!(pdf_text(&compressed(pixels)), "");
    assert_eq!(
        pdf_text(&[b"stream\n".as_slice(), pixels, b"\nendstream"].concat()),
        ""
    );

    let extracted = extract_payload(&CreateKbRecordCommand {
        file_type: Some("pdf".into()),
        content: Some("Quarterly rental agreement".into()),
        content_base64: Some(BASE64_STANDARD.encode(printed)),
        ..CreateKbRecordCommand::default()
    })
    .unwrap();
    assert_eq!(extracted.extracted_text, "Quarterly rental agreement");
    assert_eq!(extracted.mime_type, "application/pdf");
    assert_eq!(extracted.raw_bytes, printed);
}

#[test]
fn large_pages_are_read_in_one_pass() {
    assert_eq!(
        strip_html_tags(
            "a<!-- <p>no</p> --><SCRIPT src=x>if (a<b) {}</Script >b<style>p{}</style>c<styled>e<!--d"
        ),
        "a b c e"
    );
    let links: String = (0..300_000).map(|n| format!("rox://kb/{n} ")).collect();
    let started = std::time::Instant::now();
    assert_eq!(extract_document_mentions(&links).len(), 300_000);
    assert!(started.elapsed() < std::time::Duration::from_secs(20));

    // Each comment starts inside a script that never ends.
    let page = "<script><!---->".repeat(500_000);
    let started = std::time::Instant::now();
    assert_eq!(strip_html_tags(&page), "");
    assert!(started.elapsed() < std::time::Duration::from_secs(20));
}

#[test]
fn decodes_mail_in_another_language() {
    let mail = b"\
Subject: =?UTF-8?B?0JTQvtCz0L7QstC+0YA=?=\r\n\
From: =?koi8-r?Q?=E9=D7=C1=CE?= <sender@example.com>\r\n\
Content-Type: multipart/mixed; boundary=b\r\n\
\r\n\
--b\r\n\
Content-Type: text/plain; name=log.txt\r\n\
Content-Disposition: attachment; filename=log.txt\r\n\
\r\n\
attached log\r\n\
--b\r\n\
Content-Type: text/plain; charset=windows-1251\r\n\
Content-Transfer-Encoding: 8bit\r\n\
\r\n\
\xcf\xf0\xe8\xe2\xe5\xf2\0\r\n\
--b--\r\n";
    let extracted = extract_payload(&CreateKbRecordCommand {
        file_type: Some("eml".into()),
        content_base64: Some(BASE64_STANDARD.encode(mail)),
        ..CreateKbRecordCommand::default()
    })
    .unwrap();
    assert_eq!(extracted.name, "Договор");
    assert_eq!(
        extracted.extracted_text,
        "Subject: Договор\nFrom: Иван <sender@example.com>\nПривет"
    );

    let invitation = extract_payload(&CreateKbRecordCommand {
        raw_eml: Some("Subject: Call\nContent-Type: text/calendar\n\nBEGIN:VCALENDAR".into()),
        ..CreateKbRecordCommand::default()
    })
    .unwrap();
    assert_eq!(invitation.extracted_text, "Subject: Call\nBEGIN:VCALENDAR");

    // Text forwarded without the message's source keeps its first paragraph.
    let forwarded = extract_payload(&CreateKbRecordCommand {
        subject: Some("Notes".into()),
        content: Some("First paragraph\n\nSecond paragraph".into()),
        capture_source: Some(CaptureSource::MailForward),
        ..CreateKbRecordCommand::default()
    })
    .unwrap();
    assert_eq!(
        forwarded.extracted_text,
        "Subject: Notes\nFirst paragraph\n\nSecond paragraph"
    );
}

#[test]
fn reads_files_that_are_not_plain_utf8() {
    let utf16: Vec<u8> = "\u{feff}Привет, мир"
        .encode_utf16()
        .flat_map(u16::to_le_bytes)
        .collect();
    let page = "<style>p{color:red}</style><p>Hello<m-document-mention id=\"doc-1\"/></p>";
    for (file_type, bytes, text) in [
        ("txt", utf16.as_slice(), "Привет, мир"),
        ("txt", b"a\0b".as_slice(), "ab"),
        ("docx", b"PK\x03\x04\0\xff".as_slice(), ""),
        ("html", page.as_bytes(), "Hello"),
    ] {
        let extracted = extract_payload(&CreateKbRecordCommand {
            file_type: Some(file_type.into()),
            content_base64: Some(BASE64_STANDARD.encode(bytes)),
            ..CreateKbRecordCommand::default()
        })
        .unwrap();
        assert_eq!(extracted.extracted_text, text, "{file_type}");
        assert_eq!(extracted.raw_bytes, bytes, "the file is kept as it was");
        let mentions = if file_type == "html" {
            vec!["doc-1"]
        } else {
            vec![]
        };
        assert_eq!(extracted.mentioned_document_ids, mentions);
    }
}
