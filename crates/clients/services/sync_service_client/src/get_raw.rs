use super::SyncServiceClient;
use anyhow::Result;

#[cfg(test)]
mod test;

impl SyncServiceClient {
    pub async fn get_raw(&self, document_id: &str) -> Result<String> {
        let full_url = format!("{}/document/{}/raw", self.url, document_id);
        let res = self.client.get(&full_url).send().await?;

        let status_code = res.status();

        if status_code != reqwest::StatusCode::OK {
            let body: String = res.text().await?;
            tracing::error!(
                body=%body,
                status=%status_code,
                "unexpected response from sync service while getting raw document"
            );
            anyhow::bail!(body);
        }

        let raw = res.text().await?;

        Ok(raw)
    }

    /// The document's current content as JSON, or `None` when the service has
    /// no room for it.
    #[tracing::instrument(skip(self), err)]
    pub async fn find_raw(&self, document_id: &str) -> Result<Option<String>> {
        let response = self
            .client
            .get(format!("{}/document/{document_id}/raw", self.url))
            .send()
            .await
            .map_err(reqwest::Error::without_url)?;
        // Anything but 200, a redirect included, says nothing about the content.
        match response.status() {
            reqwest::StatusCode::OK => Ok(Some(
                response.text().await.map_err(reqwest::Error::without_url)?,
            )),
            reqwest::StatusCode::NOT_FOUND => Ok(None),
            status => anyhow::bail!("the sync service answered {status}"),
        }
    }
}
