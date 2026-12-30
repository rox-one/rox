//! The members a viewer would not know a channel by: active people outside
//! the viewer's team and the viewer's work domain. A support channel named
//! for a teammate is found through its customer this way.

#[cfg(test)]
mod test;

use std::collections::HashSet;

use rox_user_id::{cowlike::CowLike, email::ReadEmailParts, user_id::RoxUserIdStr};

use crate::models::{
    AddressLookup, ChannelType, ChannelWithParticipants, MemberAddress, NameLookup, OutsideMember,
};

/// The most outside members one channel lists.
pub const OUTSIDE_MEMBER_LIMIT: usize = 20;

/// Agent teammates have addresses on this reserved domain.
const AGENT_DOMAIN_SUFFIX: &str = ".invalid";

/// The channel's outside members for `viewer`, as channel name search reads
/// them: only for a named channel the viewer is an active member of; Macro
/// users other than the viewer, not agents, not in `teammates`, and not on
/// the viewer's own work domain. A free-mail or other generic domain is never
/// a work domain, so it neither excludes members nor names one.
pub fn outside_members(
    channel: &ChannelWithParticipants,
    viewer: &RoxUserIdStr<'_>,
    teammates: &HashSet<RoxUserIdStr<'static>>,
    names: &NameLookup,
    addresses: &AddressLookup,
) -> Vec<OutsideMember> {
    let named = channel
        .channel
        .name
        .as_deref()
        .is_some_and(|name| !name.trim().is_empty());
    if !named
        || channel.channel.channel_type == ChannelType::DirectMessage
        || !channel.is_participant
    {
        return Vec::new();
    }
    let own_domain = work_domain(domain_of(&sign_in_address(viewer, addresses)));
    channel
        .participants
        .iter()
        .filter(|participant| participant.left_at.is_none())
        .filter_map(|participant| {
            RoxUserIdStr::parse_from_str(&participant.user_id)
                .ok()
                .map(|member| member.into_owned())
        })
        .filter(|member| {
            let address = sign_in_address(member, addresses);
            !member.as_ref().eq_ignore_ascii_case(viewer.as_ref())
                && !address.ends_with(AGENT_DOMAIN_SUFFIX)
                && !teammates.contains(member)
                && own_domain.as_deref() != Some(domain_of(&address))
        })
        .take(OUTSIDE_MEMBER_LIMIT)
        .map(|member| {
            let address = sign_in_address(&member, addresses);
            let (email, work_domain) = match addresses.get(&member) {
                Some(MemberAddress { rox: Some(rox), .. }) => {
                    (rox.to_lowercase(), work_domain(domain_of(&address)))
                }
                // The part before the `@` and the domain would make up the
                // sign-in address together.
                Some(MemberAddress { rox: None, .. }) => (
                    address
                        .split_once('@')
                        .map_or(address.as_str(), |(local, _)| local)
                        .to_string(),
                    None,
                ),
                None => (address.clone(), work_domain(domain_of(&address))),
            };
            OutsideMember {
                name: names.get(&member).cloned(),
                email,
                work_domain,
            }
        })
        .collect()
}

/// The address `user` signs in with, lowercased; for someone without an
/// account, the one they were invited by, which their id holds.
fn sign_in_address(user: &RoxUserIdStr<'_>, addresses: &AddressLookup) -> String {
    addresses.get(user).map_or_else(
        || user.email_part().email_str().to_lowercase(),
        |address| address.sign_in.to_lowercase(),
    )
}

fn domain_of(address: &str) -> &str {
    address.rsplit_once('@').map_or("", |(_, domain)| domain)
}

/// `domain`, lowercased, unless anyone can get an address on it.
fn work_domain(domain: &str) -> Option<String> {
    let domain = domain.to_ascii_lowercase();
    (!generic_email_domains::is_generic_email_domain(&domain)).then_some(domain)
}
