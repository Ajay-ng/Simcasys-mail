use serde::{Deserialize, Serialize};
use uuid::Uuid;

use crate::rbac::{OrgRole, Permission};

/// Verified authenticated user derived strictly from server-side session lookup.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuthUser {
    pub user_id: Uuid,
    pub session_id: Uuid,
    pub email: String,
    pub full_name: String,
    pub is_super_admin: bool,
    pub csrf_token: String,
}

/// Verified tenant context derived strictly from server-side session + active membership.
/// Never constructed from client-supplied organization_id alone.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TenantContext {
    pub user_id: Uuid,
    pub session_id: Uuid,
    pub organization_id: Uuid,
    pub membership_id: Uuid,
    pub role: OrgRole,
    pub custom_permissions: Vec<Permission>,
}
