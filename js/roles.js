export const STORE_CHOICES = [
  { code: "WPR", label: "Pizza Ranch Wentzville", brand: "ranch" },
  { code: "CPR", label: "Pizza Ranch Cottleville", brand: "ranch" },
  { code: "WZ", label: "Ziggi's Wentzville", brand: "ziggis" },
  { code: "SPZ", label: "Ziggi's St. Peters", brand: "ziggis" },
];

const ROLE_LABELS = { admin: "Admin", gm: "GM", manager: "Manager" };

export function isAdmin(user) {
  return !!(user && (user.admin === true || String(user.role || "").toLowerCase() === "admin"));
}

export function roleLabel(role) {
  return ROLE_LABELS[String(role || "").toLowerCase()] || "";
}

export function storeRoleParts(user) {
  const roles = user && user.storeRoles && typeof user.storeRoles === "object" ? user.storeRoles : {};
  return STORE_CHOICES.filter((store) => roles[store.code]).map((store) => {
    const role = String(roles[store.code] || "").toLowerCase();
    return {
      code: store.code,
      brand: store.brand,
      role,
      text: store.code + ": " + (roleLabel(role) || role),
    };
  });
}

export function storeRoleSummary(user) {
  if (!user) return "";
  const parts = storeRoleParts(user).map((part) => part.text);
  if (isAdmin(user)) return parts.length ? ["Admin"].concat(parts).join(" · ") : "Admin";
  return parts.join(" · ");
}

export function canManagePeople(user) {
  if (!user || typeof user !== "object") return false;
  if (isAdmin(user)) return true;
  if (user.storeRoles && typeof user.storeRoles === "object") {
    return Object.keys(user.storeRoles).some((code) => String(user.storeRoles[code] || "").toLowerCase() === "gm");
  }
  return String(user.role || "").toLowerCase() === "gm";
}

export function canUseCerts(user) {
  if (!user || typeof user !== "object") return false;
  if (isAdmin(user)) return true;
  if (user.storeRoles && typeof user.storeRoles === "object") {
    return Object.keys(user.storeRoles).some((code) => {
      const role = String(user.storeRoles[code] || "").toLowerCase();
      return role === "gm" || role === "manager";
    });
  }
  const role = String(user.role || "").toLowerCase();
  return role === "gm" || role === "manager";
}

export function storeChoiceLabel(store) {
  if (!store) return "";
  const code = String(store.code || store || "").toUpperCase();
  const known = STORE_CHOICES.find((item) => item.code === code);
  const label = store.label || (known && known.label) || "";
  const role = String(store.role || "").toLowerCase();
  const base = label ? code + " — " + label : code;
  if (role === "gm" || role === "manager") return base + " · " + roleLabel(role);
  return base;
}
