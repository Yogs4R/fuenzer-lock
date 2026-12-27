// What the transactions are called, in order. Used to list the steps before they
// happen, without loading the Stellar SDK.

export const MAIN_LABELS = {
  create: "Contracts created",
  approve: "Approved the code",
  depositPlain: "Plain vault, 100 XLM in",
  depositLocked: "Locked vault, 100 XLM in",
  replacePlain: "Code replaced, plain",
  replaceLocked: "Code replaced, locked",
  attackPlain: "Plain vault, 50 XLM stolen",
};
export const MAIN_REFUSED = "Locked vault, refused";

export const SHARED_LABELS = {
  create: "Contracts created",
  approveA: "Contract A approved",
  approveB: "Contract B approved",
  replace: "Shared code replaced, once",
};
export const SHARED_REFUSED = "Both vaults, refused";
