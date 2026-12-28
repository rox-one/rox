use super::with_instance;

#[test]
fn the_instance_is_added_to_existing_resource_attributes() {
    assert_eq!(with_instance(None, "ltg"), "macro.local.instance=ltg");
    assert_eq!(with_instance(Some(" "), "ltg"), "macro.local.instance=ltg");
    assert_eq!(
        with_instance(Some("service.namespace=macro"), "ltg"),
        "service.namespace=macro,macro.local.instance=ltg"
    );
}
