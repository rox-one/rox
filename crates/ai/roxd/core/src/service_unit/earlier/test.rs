use super::super::{
    ServiceUnitSpec, render_launchd_plist, render_systemd_unit, render_windows_task_xml,
};
use super::*;

fn spec(program: &str, profile: Option<&str>) -> ServiceUnitSpec {
    ServiceUnitSpec {
        macrod_bin: program.to_owned(),
        profile: profile.map(|name| ServiceProfile::try_new(name).unwrap()),
        log_path: Some("/Users/demo/.macrod/macrod.log".to_owned()),
        windows_user_id: Some("demo".to_owned()),
    }
}

#[test]
fn a_service_is_roxds_only_when_it_starts_roxd() {
    for profile in [None, Some("work")] {
        for (program, ours) in [
            ("/home/demo/.local/bin/roxd", true),
            ("/home/de mo/.local/bin/roxd", true),
            ("/home/demo/.local/bin/macrod", false),
            ("/home/roxd/.local/bin/macrod", false),
            ("/home/demo/.local/bin/not-roxd", false),
        ] {
            let spec = spec(program, profile);
            let plist = render_launchd_plist(&spec).unwrap();
            assert_eq!(plist_starts_roxd(&plist), ours, "{program}");
            let unit = render_systemd_unit(&spec).unwrap();
            assert_eq!(systemd_unit_starts_roxd(&unit), ours, "{program}");
        }
        for (program, ours) in [
            (r"C:\Users\demo\AppData\Local\Programs\roxd\roxd.exe", true),
            (r"C:\Users\demo\AppData\Local\Programs\roxd\RoxD.exe", true),
            // In capitals, because the brand tool rewrites the lowercase file name.
            (
                r"C:\Users\demo\AppData\Local\Programs\macrod\macrod.EXE",
                false,
            ),
            (r"C:\Users\roxd\macrod.EXE", false),
        ] {
            let xml = render_windows_task_xml(&spec(program, profile)).unwrap();
            assert_eq!(task_xml_starts_roxd(&xml), ours, "{program}");
        }
    }
}

#[test]
fn the_names_are_those_of_versions_up_to_2_6_0() {
    let work = ServiceProfile::try_new("work").unwrap();
    assert_eq!(launchd_label(None), "com.macro.macrod");
    assert_eq!(launchd_label(Some(&work)), "com.macro.macrod.work");
    assert_eq!(systemd_unit_name(None), "macrod.service");
    assert_eq!(systemd_unit_name(Some(&work)), "macrod-work.service");
    assert_eq!(windows_task_name(None), "Macrod");
    assert_eq!(windows_task_name(Some(&work)), "Macrod-work");
}
