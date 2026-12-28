use super::*;

#[test]
fn a_linked_library_brings_the_package_it_points_into() {
    let answer = "\tlinux-vdso.so.1 (0x00007f8c79861000)\n\
        \tlibgcc_s.so.1 => /nix/store/aaa-gcc-lib/lib/libgcc_s.so.1 (0x00007f8c7982c000)\n\
        \tlibc.so.6 => /nix/store/bbb-glibc/lib/libc.so.6 (0x00007f8c75a00000)\n\
        \tlibz.so.1 => /usr/lib/libz.so.1 (0x00007f8c75a00000)\n";

    let packages = store_packages(answer, |library| {
        Ok(match library.file_name().and_then(|name| name.to_str()) {
            Some("libgcc_s.so.1") => "/nix/store/ccc-libgcc/lib/libgcc_s.so.1".into(),
            _ => library.to_owned(),
        })
    })
    .unwrap();

    let expected = ["aaa-gcc-lib", "bbb-glibc", "ccc-libgcc"];
    assert_eq!(
        packages,
        expected.map(|name| Path::new(NIX_STORE).join(name)).into()
    );
}
