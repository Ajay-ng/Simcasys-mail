pub mod error;
pub mod rbac;
pub mod tenant;

pub use error::{AppError, DomainResult};
pub use rbac::{
    can_modify_target_membership, has_permission, OrgRole, Permission, PlatformContext,
    PlatformPermission,
};
pub use tenant::{AuthUser, TenantContext};
