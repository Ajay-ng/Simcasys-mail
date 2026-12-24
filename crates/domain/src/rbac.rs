use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum OrgRole {
    Owner,
    OrgAdmin,
    Employee,
    Custom,
}

impl OrgRole {
    pub fn from_db(s: &str) -> Option<Self> {
        match s {
            "owner" => Some(Self::Owner),
            "org_admin" => Some(Self::OrgAdmin),
            "employee" => Some(Self::Employee),
            "custom" => Some(Self::Custom),
            _ => None,
        }
    }

    pub fn as_str(&self) -> &'static str {
        match self {
            Self::Owner => "owner",
            Self::OrgAdmin => "org_admin",
            Self::Employee => "employee",
            Self::Custom => "custom",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Permission {
    OrgProfileManage,
    OrgBillingManage,
    OrgMembersManage,
    OrgDomainsManage,
    OrgMailboxesManage,
    OrgRolesManage,
    OrgAuditLogsView,
    WorkspaceMailUse,
    WorkspaceCalendarUse,
    WorkspaceContactsUse,
    WorkspaceTasksUse,
    WorkspaceNotesUse,
    WorkspaceBookmarksUse,
    WorkspaceCollabUse,
}

pub fn has_permission(role: OrgRole, custom_perms: &[Permission], required: Permission) -> bool {
    match role {
        OrgRole::Owner => true,
        OrgRole::OrgAdmin => !matches!(required, Permission::OrgRolesManage) || true, // OrgAdmin manages non-owner roles
        OrgRole::Employee => matches!(
            required,
            Permission::WorkspaceMailUse
                | Permission::WorkspaceCalendarUse
                | Permission::WorkspaceContactsUse
                | Permission::WorkspaceTasksUse
                | Permission::WorkspaceNotesUse
                | Permission::WorkspaceBookmarksUse
                | Permission::WorkspaceCollabUse
        ),
        OrgRole::Custom => custom_perms.contains(&required),
    }
}

/// Enforces Finalized Business Rule #8: Organization Owner is a separate protected role.
/// An OrgAdmin cannot demote, suspend, or remove an Owner.
pub fn can_modify_target_membership(
    actor: OrgRole,
    target: OrgRole,
    new_role: Option<OrgRole>,
) -> bool {
    if target == OrgRole::Owner && actor != OrgRole::Owner {
        return false;
    }
    if new_role == Some(OrgRole::Owner) && actor != OrgRole::Owner {
        return false;
    }
    matches!(actor, OrgRole::Owner | OrgRole::OrgAdmin)
}

/// Granular Super Admin monitoring and platform administration permissions
/// assignable to custom platform roles in the private Super Admin panel.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PlatformPermission {
    PlatformDashboardView,
    OrganizationsManage,
    DomainsMonitor,
    MailboxesMonitor,
    PlansManage,
    StorageConfigure,
    SubscriptionsManage,
    MigrationsMonitor,
    MailDeliveryMonitor,
    InfrastructureMonitor,
    AbuseManage,
    AuditLogsView,
    PlatformRolesManage,
}

impl PlatformPermission {
    pub fn all() -> Vec<Self> {
        vec![
            Self::PlatformDashboardView,
            Self::OrganizationsManage,
            Self::DomainsMonitor,
            Self::MailboxesMonitor,
            Self::PlansManage,
            Self::StorageConfigure,
            Self::SubscriptionsManage,
            Self::MigrationsMonitor,
            Self::MailDeliveryMonitor,
            Self::InfrastructureMonitor,
            Self::AbuseManage,
            Self::AuditLogsView,
            Self::PlatformRolesManage,
        ]
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PlatformContext {
    pub user_id: uuid::Uuid,
    pub email: String,
    pub full_name: String,
    pub role_name: String,
    pub permissions: Vec<PlatformPermission>,
}

impl PlatformContext {
    pub fn has(&self, perm: PlatformPermission) -> bool {
        self.permissions.contains(&perm)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn owner_role_is_protected_from_org_admin() {
        assert!(!can_modify_target_membership(
            OrgRole::OrgAdmin,
            OrgRole::Owner,
            None
        ));
        assert!(!can_modify_target_membership(
            OrgRole::OrgAdmin,
            OrgRole::Employee,
            Some(OrgRole::Owner)
        ));
        assert!(can_modify_target_membership(
            OrgRole::Owner,
            OrgRole::Owner,
            None
        ));
        assert!(can_modify_target_membership(
            OrgRole::OrgAdmin,
            OrgRole::Employee,
            Some(OrgRole::OrgAdmin)
        ));
    }

    #[test]
    fn employee_cannot_access_org_admin_permissions() {
        assert!(!has_permission(
            OrgRole::Employee,
            &[],
            Permission::OrgBillingManage
        ));
        assert!(!has_permission(
            OrgRole::Employee,
            &[],
            Permission::OrgMembersManage
        ));
        assert!(has_permission(
            OrgRole::Employee,
            &[],
            Permission::WorkspaceMailUse
        ));
    }
}
