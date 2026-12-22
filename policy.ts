export const requireReview = () =>
  process.env.BMC_CHANNEL_ENABLE === "true" ||
  process.env.PILOT_SEND === "enabled" ||
  process.env.BMC_REQUIRE_REVIEW === "true";
export const requireMfa = () =>
  process.env.BMC_CHANNEL_ENABLE === "true" ||
  process.env.PILOT_SEND === "enabled" ||
  process.env.BMC_REQUIRE_MFA === "true";
