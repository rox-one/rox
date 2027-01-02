use super::*;

#[test]
fn parts_add_up_to_the_file() {
    for size in [
        1,
        PART_BYTES - 1,
        PART_BYTES,
        PART_BYTES + 1,
        7 * PART_BYTES + 3,
        MAX_PART_UPLOAD_BYTES,
    ] {
        let plan = PartPlan::new(size).unwrap();
        let sizes: Vec<u64> = (1..=plan.part_count())
            .map(|number| plan.part_size(number).unwrap())
            .collect();
        assert_eq!(sizes.iter().sum::<u64>(), size);
        assert!(sizes[..sizes.len() - 1].iter().all(|s| *s == PART_BYTES));
        assert!(*sizes.last().unwrap() > 0);
        assert_eq!(plan.part_size(0), None);
        assert_eq!(plan.part_size(plan.part_count() + 1), None);
    }
}

#[test]
fn refuses_empty_and_oversized_files() {
    assert!(PartPlan::new(0).is_err());
    assert!(PartPlan::new(MAX_PART_UPLOAD_BYTES + 1).is_err());
}

#[test]
fn steps_read_as_the_client_writes_them() {
    let step: PartUploadStep =
        serde_json::from_str(r#"{"step":"link","uploadId":"u","size":5,"partNumber":2}"#).unwrap();
    assert_eq!(
        step,
        PartUploadStep::Link {
            upload_id: "u".into(),
            size: 5,
            part_number: 2
        }
    );
    assert_eq!(
        serde_json::to_string(&PartUploadAnswer::Started {
            upload_id: "u".into(),
            part_size: 1,
            part_count: 2
        })
        .unwrap(),
        r#"{"step":"started","uploadId":"u","partSize":1,"partCount":2}"#
    );
}

#[test]
fn the_schema_names_fields_as_they_are_sent() {
    use utoipa::PartialSchema as _;
    for (schema, fields) in [
        (
            serde_json::to_string(&PartUploadStep::schema()).unwrap(),
            vec!["uploadId", "partNumber"],
        ),
        (
            serde_json::to_string(&PartUploadAnswer::schema()).unwrap(),
            vec!["uploadId", "partSize", "partCount", "presignedUrl"],
        ),
    ] {
        for field in fields {
            assert!(schema.contains(&format!("\"{field}\"")), "{field}");
        }
        assert!(!schema.contains('_'), "{schema}");
    }
}
