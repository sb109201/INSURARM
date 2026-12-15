import assert from "node:assert/strict";
import test from "node:test";
import { ACCESS_SCOPES, KNOWN_FIELDS, PERMISSIONS, ROLE_TEMPLATES, permissionDefinition } from "./catalog.js";

test("every role grant points at a known permission and a legal scope", () => {
  for (const role of ROLE_TEMPLATES) {
    for (const grant of role.grants) {
      const permission = permissionDefinition(grant.code);
      assert.ok(permission, `${role.key} grants unknown permission ${grant.code}`);
      assert.ok(ACCESS_SCOPES.includes(grant.scope));
      if (permission.audience === "platform") assert.equal(grant.scope, "platform");
      if (permission.audience !== "platform") assert.notEqual(grant.scope, "platform");
    }
  }
});

test("no seeded role receives privileged document access", () => {
  for (const role of ROLE_TEMPLATES) {
    assert.equal(
      role.grants.some((grant) => grant.code === "documents.privileged_access"),
      false,
      role.key,
    );
  }
});

test("organization admin receives every tenant permission and no platform permission", () => {
  const admin = ROLE_TEMPLATES.find((role) => role.key === "org_admin");
  assert.ok(admin);
  const codes = new Set(admin.grants.map((grant) => grant.code));
  for (const permission of PERMISSIONS) {
    if (permission.audience === "tenant") assert.equal(codes.has(permission.code), true, permission.code);
    else assert.equal(codes.has(permission.code), false, permission.code);
  }
});

test("field allowlists only name known response fields", () => {
  for (const role of ROLE_TEMPLATES) {
    for (const [resource, fields] of Object.entries(role.fieldAllowlists ?? {})) {
      const known = KNOWN_FIELDS[resource];
      assert.ok(known, `${role.key} allowlist uses unknown resource ${resource}`);
      for (const field of fields) assert.ok(known.includes(field), `${role.key} ${resource}.${field}`);
    }
  }
});
