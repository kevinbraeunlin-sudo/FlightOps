// Explicit owner-approved provisional game calibration release, independent of evidence registry.
// Only these models switch; old flight motion versions use the frozen legacy source.
export const BOEING_ACTIVATED_IDS=Object.freeze(["737-100","737-200","737-300","737-400","737-500","737-600","737-700","737-800","737-900","737-max-7","737-max-9","747-100","747-200","747-300","747-400","757-200","757-300","767-200","767-200er","767-300","767-300er","767-300f","767-400er","777-200","777-200er","777-200lr","777-300","777-300er","777f","787-8","787-9","787-10"]);
export const boeingProfileReleased=id=>BOEING_ACTIVATED_IDS.includes(id);
