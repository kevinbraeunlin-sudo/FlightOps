// Explicit simulator decision height, not a published instrument minimum.
export const LANDING_DECISION_AGL_FT=200;
export const FINAL_GLIDE_FT_PER_NM=318;
export const MODELED_TOUCHDOWN_M=300;
export const LANDING_DECISION_ALONG_NM=LANDING_DECISION_AGL_FT/FINAL_GLIDE_FT_PER_NM-MODELED_TOUCHDOWN_M/1852;
