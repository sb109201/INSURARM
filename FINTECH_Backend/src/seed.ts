import { prisma } from "./db.js";
import { PERMISSIONS, ROLE_TEMPLATES } from "./authz/catalog.js";
import { hashPassword } from "./services/passwords.js";
import { cloneTemplateRoles } from "./services/roles.js";

async function syncTemplates(): Promise<void> {
  await prisma.$executeRawUnsafe(
    `CREATE UNIQUE INDEX IF NOT EXISTS roles_template_key_unique ON "Role" (key) WHERE "organizationId" IS NULL`,
  );

  for (const permission of PERMISSIONS) {
    await prisma.permission.upsert({
      where: { code: permission.code },
      create: permission,
      update: {
        description: permission.description,
        resource: permission.resource,
        action: permission.action,
        audience: permission.audience,
      },
    });
  }

  const permissions = await prisma.permission.findMany();
  const byCode = new Map(permissions.map((permission) => [permission.code, permission]));

  for (const template of ROLE_TEMPLATES) {
    const existing = await prisma.role.findFirst({ where: { organizationId: null, key: template.key } });
    const role = existing
      ? await prisma.role.update({
          where: { id: existing.id },
          data: { name: template.name, description: template.description, isTemplate: true },
        })
      : await prisma.role.create({
          data: { key: template.key, name: template.name, description: template.description, isTemplate: true },
        });

    await prisma.rolePermission.deleteMany({ where: { roleId: role.id } });
    await prisma.rolePermission.createMany({
      data: template.grants.map((grant) => {
        const permission = byCode.get(grant.code);
        if (!permission) throw new Error(`Missing permission ${grant.code}`);
        return { roleId: role.id, permissionId: permission.id, scope: grant.scope };
      }),
    });
    await prisma.fieldPolicy.deleteMany({ where: { roleId: role.id } });
    const fields = Object.entries(template.fieldAllowlists ?? {}).flatMap(([resource, names]) =>
      names.map((field) => ({ roleId: role.id, resource, field })),
    );
    if (fields.length > 0) await prisma.fieldPolicy.createMany({ data: fields });
  }
}

async function seedDemo(): Promise<void> {
  if (process.env.SEED_DEMO === "false") return;
  const password = process.env.SEED_PASSWORD ?? "";
  if (password.length < 8) throw new Error("Set SEED_PASSWORD to at least 8 characters to seed demo users.");
  const existing = await prisma.organization.findUnique({ where: { slug: "demo-agency" } });
  if (existing) return;

  const passwordHash = await hashPassword(password);
  const organization = await prisma.organization.create({
    data: {
      name: "Demo Insurance Agency",
      slug: "demo-agency",
      subscriptionStatus: "active",
      subscriptionPlan: "agency",
    },
  });
  await cloneTemplateRoles(organization.id);

  const orgRole = async (key: string) => {
    const role = await prisma.role.findFirst({ where: { organizationId: organization.id, key } });
    if (!role) throw new Error(`Missing cloned role ${key}`);
    return role;
  };

  const createEmployee = async (email: string, name: string, roleKeys: string[]) => {
    const roles = await Promise.all(roleKeys.map((key) => orgRole(key)));
    return prisma.user.create({
      data: {
        organizationId: organization.id,
        email,
        name,
        passwordHash,
        userRoles: { create: roles.map((role) => ({ roleId: role.id })) },
      },
    });
  };

  const superRole = await prisma.role.findFirst({ where: { organizationId: null, key: "super_admin" } });
  if (!superRole) throw new Error("Missing super admin template.");
  await prisma.user.create({
    data: {
      email: "platform@fintech.local",
      name: "Platform Admin",
      passwordHash,
      userRoles: { create: { roleId: superRole.id } },
    },
  });

  const admin = await createEmployee("admin@demo.local", "Organization Admin", ["org_admin"]);
  const manager = await createEmployee("manager@demo.local", "Sales Manager", ["sales_manager"]);
  const agent = await createEmployee("agent@demo.local", "Insurance Agent", ["insurance_agent"]);
  const ops = await createEmployee("ops@demo.local", "Policy Operations", ["policy_operations"]);
  const claimsOfficer = await createEmployee("claims@demo.local", "Claims Officer", ["claims_officer"]);
  await createEmployee("finance@demo.local", "Finance Executive", ["finance_executive"]);
  await createEmployee("support@demo.local", "Customer Support", ["customer_support"]);
  await createEmployee("multi@demo.local", "Agent and Operations", ["insurance_agent", "policy_operations"]);

  const team = await prisma.team.create({
    data: {
      organizationId: organization.id,
      name: "Retail Sales",
      managerId: manager.id,
      members: { create: [{ userId: manager.id }, { userId: agent.id }] },
    },
  });

  await prisma.insuranceProduct.createMany({
    data: [
      { organizationId: organization.id, insurerName: "HDFC ERGO", productName: "Optima Restore", category: "health" },
      { organizationId: organization.id, insurerName: "LIC", productName: "Tech Term", category: "life" },
    ],
  });

  const month = new Date();
  await prisma.salesTarget.create({
    data: {
      organizationId: organization.id,
      teamId: team.id,
      periodStart: new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1)),
      targetPremiumPaise: 50_000_000,
    },
  });

  const lead = await prisma.lead.create({
    data: {
      organizationId: organization.id,
      name: "Asha Menon",
      phone: "9810000000",
      email: "asha@example.com",
      source: "website",
      productInterest: "health",
      status: "quotation_sent",
      followUpOn: new Date(),
      assignedToId: agent.id,
      createdById: manager.id,
      teamId: team.id,
    },
  });

  const customer = await prisma.customer.create({
    data: {
      organizationId: organization.id,
      customerCode: "CUS-DEMO01",
      name: "Ravi Iyer",
      phone: "9820000000",
      email: "ravi@example.com",
      address: "Bengaluru",
      nomineeName: "Meera Iyer",
      kycStatus: "verified",
      ownerId: agent.id,
      teamId: team.id,
    },
  });

  const customerRole = await orgRole("customer");
  await prisma.user.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      email: "customer@demo.local",
      name: "Ravi Iyer",
      passwordHash,
      userRoles: { create: { roleId: customerRole.id } },
    },
  });

  const end = new Date();
  end.setUTCDate(end.getUTCDate() + 20);
  const start = new Date();
  start.setUTCFullYear(start.getUTCFullYear() - 1);

  const policy = await prisma.policy.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      agentId: agent.id,
      teamId: team.id,
      policyNumber: "POL-DEMO-1001",
      insurerName: "HDFC ERGO",
      productName: "Optima Restore",
      premiumPaise: 1_850_000,
      sumInsuredPaise: 50_000_000,
      startDate: start,
      endDate: end,
    },
  });

  await prisma.quotation.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      leadId: lead.id,
      agentId: agent.id,
      teamId: team.id,
      insurerName: "HDFC ERGO",
      productName: "Optima Restore",
      premiumPaise: 1_850_000,
    },
  });

  await prisma.proposal.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      agentId: agent.id,
      assignedToId: ops.id,
      teamId: team.id,
      status: "document_verification",
      insurerName: "LIC",
      productName: "Tech Term",
    },
  });

  await prisma.payment.create({
    data: {
      organizationId: organization.id,
      policyId: policy.id,
      customerId: customer.id,
      agentId: agent.id,
      teamId: team.id,
      kind: "premium",
      status: "collected",
      amountPaise: 1_850_000,
      reference: "GATEWAY-1001",
      paidAt: new Date(),
    },
  });

  await prisma.commission.create({
    data: {
      organizationId: organization.id,
      policyId: policy.id,
      agentId: agent.id,
      teamId: team.id,
      amountPaise: 185_000,
      status: "payable",
    },
  });

  const claim = await prisma.claim.create({
    data: {
      organizationId: organization.id,
      policyId: policy.id,
      customerId: customer.id,
      agentId: agent.id,
      assignedOfficerId: claimsOfficer.id,
      teamId: team.id,
      claimNumber: "CLM-DEMO-1001",
      status: "documents_pending",
    },
  });

  await prisma.document.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      policyId: policy.id,
      claimId: claim.id,
      kind: "policy_schedule",
      fileName: "policy-schedule.pdf",
      storageKey: "object-storage/demo/policy-schedule.pdf",
    },
  });

  await prisma.ticket.create({
    data: {
      organizationId: organization.id,
      customerId: customer.id,
      policyId: policy.id,
      openedById: admin.id,
      agentId: agent.id,
      teamId: team.id,
      department: "customer_support",
      subject: "Policy document not received",
      description: "Customer asked for the policy schedule again.",
      status: "open",
    },
  });

  await prisma.integration.create({
    data: { provider: "payment-gateway", status: "configured", configRef: "PAYMENT_GATEWAY_SECRET" },
  });

  }

async function main(): Promise<void> {
  await syncTemplates();
  await seedDemo();
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
