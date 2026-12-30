import { typed, type Part } from "./origin";
export const juniper: Part[] = [
  typed(
    "Build a website for Juniper Studio, our clothing brand, with a product gallery and a contact form. No online payments. Budget is ₹25000.",
  ),
  {
    name: "Demo voice note (simulated)",
    kind: "audio/webm",
    segments: [
      { location: 4, text: "I will supply the collection photos." },
      { location: 12, text: "Budget is ₹30000." },
    ],
  },
];
