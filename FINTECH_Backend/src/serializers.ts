export function iso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export function leadDto(lead: {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  status: string;
  source: string | null;
  productInterest: string | null;
  followUpOn: Date | null;
  lostReason: string | null;
  assignedToId: string | null;
  teamId: string | null;
  createdById: string;
  createdAt: Date;
}) {
  return {
    id: lead.id,
    name: lead.name,
    phone: lead.phone,
    email: lead.email,
    status: lead.status,
    source: lead.source,
    productInterest: lead.productInterest,
    followUpOn: iso(lead.followUpOn),
    lostReason: lead.lostReason,
    assignedToId: lead.assignedToId,
    teamId: lead.teamId,
    createdById: lead.createdById,
    createdAt: iso(lead.createdAt),
  };
}

export function customerDto(customer: {
  id: string;
  customerCode: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  nomineeName: string | null;
  kycStatus: string;
  ownerId: string | null;
  teamId: string | null;
  createdAt: Date;
}) {
  return {
    id: customer.id,
    customerCode: customer.customerCode,
    name: customer.name,
    phone: customer.phone,
    email: customer.email,
    address: customer.address,
    nomineeName: customer.nomineeName,
    kycStatus: customer.kycStatus,
    ownerId: customer.ownerId,
    teamId: customer.teamId,
    createdAt: iso(customer.createdAt),
  };
}

export function policyDto(policy: {
  id: string;
  policyNumber: string;
  status: string;
  insurerName: string;
  productName: string;
  premiumPaise: number;
  sumInsuredPaise: number | null;
  startDate: Date;
  endDate: Date;
  customerId: string;
  agentId: string;
  teamId: string | null;
  proposalId: string | null;
}) {
  return {
    id: policy.id,
    policyNumber: policy.policyNumber,
    status: policy.status,
    insurerName: policy.insurerName,
    productName: policy.productName,
    premiumPaise: policy.premiumPaise,
    sumInsuredPaise: policy.sumInsuredPaise,
    startDate: iso(policy.startDate),
    endDate: iso(policy.endDate),
    customerId: policy.customerId,
    agentId: policy.agentId,
    teamId: policy.teamId,
    proposalId: policy.proposalId,
  };
}

export function claimDto(claim: {
  id: string;
  claimNumber: string;
  status: string;
  policyId: string;
  customerId: string;
  agentId: string | null;
  assignedOfficerId: string | null;
  teamId: string | null;
  settlementPaise: number | null;
  rejectionReason: string | null;
  createdAt: Date;
}) {
  return {
    id: claim.id,
    claimNumber: claim.claimNumber,
    status: claim.status,
    policyId: claim.policyId,
    customerId: claim.customerId,
    agentId: claim.agentId,
    assignedOfficerId: claim.assignedOfficerId,
    teamId: claim.teamId,
    settlementPaise: claim.settlementPaise,
    rejectionReason: claim.rejectionReason,
    createdAt: iso(claim.createdAt),
  };
}

export function paymentDto(payment: {
  id: string;
  policyId: string;
  customerId: string;
  agentId: string | null;
  kind: string;
  status: string;
  amountPaise: number;
  reference: string | null;
  failureReason: string | null;
  paidAt: Date | null;
  reconciledAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: payment.id,
    policyId: payment.policyId,
    customerId: payment.customerId,
    agentId: payment.agentId,
    kind: payment.kind,
    status: payment.status,
    amountPaise: payment.amountPaise,
    reference: payment.reference,
    failureReason: payment.failureReason,
    paidAt: iso(payment.paidAt),
    reconciledAt: iso(payment.reconciledAt),
    createdAt: iso(payment.createdAt),
  };
}
