pub fn http_client() -> anyhow::Result<reqwest::Client> {
    let ca = std::fs::read(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../../../infra/local/generated/authority/ca.pem"),
    )?;
    Ok(reqwest::Client::builder()
        .add_root_certificate(reqwest::Certificate::from_pem(&ca)?)
        .build()?)
}
