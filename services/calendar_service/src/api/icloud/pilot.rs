//! Default-deny deployment pilot gate; not based on email or browser input.
use uuid::Uuid;
const MAX_PILOT_OWNERS: usize = 100;
/// Explicit canonical owner UUID allowlists. Read and write are independently
/// gated; an empty list never enables any account.
pub struct ICloudPilotGate {
    read: Vec<Uuid>,
    write: Vec<Uuid>,
    writes_enabled: bool,
}
impl ICloudPilotGate {
    /// Parse comma-separated canonical personal account UUIDs. A malformed
    /// value, nil UUID or a write ID absent from the read pilot fails closed.
    pub fn parse(
        read: Option<&str>,
        write: Option<&str>,
        writes_enabled: bool,
    ) -> Result<Self, &'static str> {
        fn ids(value: Option<&str>) -> Result<Vec<Uuid>, &'static str> {
            let value = value.unwrap_or("").trim();
            if value.is_empty() {
                return Ok(vec![]);
            }
            let mut ids = Vec::new();
            for element in value.split(',') {
                if ids.len() >= MAX_PILOT_OWNERS {
                    return Err("too many iCloud pilot owner IDs");
                }
                let id =
                    Uuid::parse_str(element.trim()).map_err(|_| "invalid iCloud pilot owner ID")?;
                if id.is_nil() {
                    return Err("invalid iCloud pilot owner ID");
                }
                ids.push(id);
            }
            ids.sort_unstable();
            ids.dedup();
            Ok(ids)
        }
        let read = ids(read)?;
        let write = ids(write)?;
        if write.iter().any(|id| read.binary_search(id).is_err()) {
            return Err("iCloud write pilot must be a subset of read pilot");
        }
        Ok(Self {
            read,
            write,
            writes_enabled,
        })
    }
    /// Whether a read pilot can start; false with missing/empty configuration.
    pub fn is_empty(&self) -> bool {
        self.read.is_empty()
    }
    /// Exact UUIDs eligible for background synchronization.
    pub(super) fn read_owner_ids(&self) -> &[Uuid] {
        &self.read
    }
    /// Read eligibility for the authenticated canonical personal owner.
    pub(super) fn can_read(&self, owner: Uuid) -> bool {
        self.read.binary_search(&owner).is_ok()
    }
    /// Write eligibility requires separate global write switch and explicit write membership.
    pub(super) fn can_write(&self, owner: Uuid) -> bool {
        self.writes_enabled && self.can_read(owner) && self.write.binary_search(&owner).is_ok()
    }
    /// Whether any writes can be admitted.
    pub(super) fn any_writes(&self) -> bool {
        self.writes_enabled && !self.write.is_empty()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    const A: &str = "00000000-0000-0000-0000-000000000001";
    const B: &str = "00000000-0000-0000-0000-000000000002";
    #[test]
    fn empty_config_never_exposes_read_or_write() {
        let gate = ICloudPilotGate::parse(None, None, true).unwrap();
        assert!(gate.is_empty());
        assert!(!gate.can_read(A.parse().unwrap()));
        assert!(!gate.can_write(A.parse().unwrap()));
        assert!(!gate.any_writes());
    }
    #[test]
    fn read_and_write_are_independent_personal_owner_sets() {
        let gate = ICloudPilotGate::parse(Some(&format!("{A},{B}")), Some(A), true).unwrap();
        let a = A.parse().unwrap();
        let b = B.parse().unwrap();
        let other = Uuid::from_u128(3);
        assert!(gate.can_read(a) && gate.can_read(b) && gate.can_write(a));
        assert!(!gate.can_write(b));
        assert!(!gate.can_read(other) && !gate.can_write(other));
        assert_eq!(gate.read_owner_ids(), &[a, b]);
        let read_only = ICloudPilotGate::parse(Some(A), Some(A), false).unwrap();
        assert!(read_only.can_read(a));
        assert!(!read_only.can_write(a));
    }
    #[test]
    fn invalid_or_out_of_scope_configuration_fails_closed() {
        for value in [
            "*",
            "some@example.test",
            "00000000-0000-0000-0000-000000000000",
            "not-an-id",
            "00000000-0000-0000-0000-000000000001,",
        ] {
            assert!(ICloudPilotGate::parse(Some(value), None, true).is_err());
        }
        assert!(ICloudPilotGate::parse(Some(A), Some(B), true).is_err());
        assert!(ICloudPilotGate::parse(None, Some(A), false).is_err());
    }
}
