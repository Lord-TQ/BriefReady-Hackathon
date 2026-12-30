import type { Signal } from "./technology";
export const vocabulary = {
  authentication:
    /\bauth(?:entication)?\b|authService|next-auth|supabase\.auth|log\s?in|sign[- ]?in|passport|get(?:Server)?Session|\bsession\b|oauth|google auth/i,
  registration: /register|registration|sign[- ]?up|createUser/i,
  dashboard: /dashboard/i,
  search: /search|filter/i,
  payment: /payment|checkout|stripe|razorpay|invoice|paypal/i,
  cart: /CartPage|CartItem|\bcarts?\b|addToCart|shoppingCart/i,
  booking: /bookings?|reservations?|bookSlot/i,
  notification: /notif|sendEmail/i,
  upload: /upload/i,
  report: /reports?\b|reportPage|analytics/i,
  admin: /admin/i,
  profile: /profile/i,
  integration:
    /integrat|twilio|sendgrid|webhook|supabase|firebase|stripe|razorpay/i,
  googleLogin: /google[- ]?(?:oauth|auth|login|sign[- ]?in)|signInWithGoogle/i,
  passwordLogin: /password|signInWithEmail/i,
};
export type Topic = keyof typeof vocabulary;
export const topics = Object.keys(vocabulary) as Topic[];
export type Evidence = Signal & { file: string; id: string };
export const statuses = [
  "implementation-evidence",
  "partial",
  "declaration-only",
  "no-evidence",
  "unknown",
] as const;
export function features(evidence: Evidence[], incomplete: boolean) {
  const placeholders = new Set(
    evidence.filter((x) => x.kind === "placeholder").map((x) => x.file),
  );
  return topics.map((topic) => {
    const hits = evidence.filter(
      (f) =>
        f.kind !== "placeholder" &&
        vocabulary[topic].test(
          f.value +
            " " +
            (f.method === "path" ? f.file.replace(/[/.]/g, " ") : ""),
        ),
    );
    const calls = hits.filter(
      (x) => x.kind === "call" || x.kind === "authentication-reference",
    );
    const implemented = calls.some(
      (x) =>
        x.method === "ast" &&
        !placeholders.has(x.file) &&
        /^(?:auth\.signInWith(?:Password|OAuth|EmailAndPassword)|passport\.authenticate|signInWithEmailAndPassword|createUserWithEmailAndPassword|auth\.signUp|stripe\.(?:paymentIntents|checkout\.sessions)\.create|razorpay\.orders\.create|twilio\.messages\.create)$/.test(
          x.value,
        ),
    );
    const status = implemented
      ? statuses[0]
      : calls.length
        ? statuses[1]
        : hits.length
          ? statuses[2]
          : incomplete
            ? statuses[4]
            : statuses[3];
    return {
      topic,
      status,
      evidence: [...new Set([...calls, ...hits].map((x) => x.id))].slice(0, 32),
    };
  });
}
