// Deliberately not `server-only`: this file holds no secret and no database
// access, just the wording we registered with Meta, and `npm run wa:templates`
// needs to read it from a plain Node script.
/**
 * The message templates, as they must be submitted to Meta.
 *
 * They live in code so the thing we send and the thing Meta approved are one
 * definition rather than two that drift. `npm run wa:templates` prints them
 * for pasting into WhatsApp Manager.
 *
 * All four are **utility**: they are about a transaction the guest has
 * already made. Meta has the last word on the category, though, and can move
 * the review one to marketing, which costs about seven times as much.
 *
 * A template body uses {{1}}, {{2}}… positionally. Meta rejects a template
 * whose body starts or ends with a variable, or has two in a row, so each one
 * below keeps words around them.
 */
import { LEGAL } from "@/lib/legal";

export type TemplateDef = {
  /** The name registered with Meta. Lower snake case; it is an identifier. */
  name: string;
  category: "UTILITY";
  language: "en";
  body: string;
  /** What each {{n}} means, in order — for the submission form and for us. */
  variables: string[];
  /** A link button. `dynamic` ones take the order's code after the fixed address. */
  button?: { text: string; url: string; dynamic: boolean; example?: string };
  example: string[];
  /** Whether the template is needed for what is switched on by default. */
  needed: boolean;
};

const site = () => process.env.NEXT_PUBLIC_SITE_URL ?? "https://abuandbeyond.in";

export const TEMPLATES: Record<string, TemplateDef> = {
  order_confirmed: {
    name: "order_confirmed",
    category: "UTILITY",
    language: "en",
    body:
      "Thanks {{1}}, your Abu & Beyond order #{{2}} is confirmed for {{3}}. " +
      "Track it any time with the button below.",
    variables: ["guest first name", "order number", "amount, or the delivery time if it was scheduled"],
    button: { text: "Track my order", url: `${site()}/o/`, dynamic: true, example: "d32db84e63" },
    example: ["Rahul", "1042", "₹598.00, pay on delivery"],
    needed: true,
  },

  /**
   * The Google review ask. Two rules shape the wording:
   *   - Meta counts a feedback request as utility only when it is about one
   *     specific order, so the order number stays in.
   *   - Google forbids asking only happy guests for reviews ("if you liked
   *     it…"), so everyone is asked the same way.
   * It asks for a call, not a reply: connected straight to Meta, replies get
   * an automatic answer and no one on the team sees them.
   */
  order_delivered: {
    name: "order_delivered",
    category: "UTILITY",
    language: "en",
    body:
      "Your Abu & Beyond order #{{1}} has been {{2}}. Please tell us how this order was " +
      "by leaving a Google review with the button below. If anything was wrong with it, " +
      `please call us on ${LEGAL.support.phoneDisplay} and we will look into it.`,
    variables: ["order number", "delivered, or picked up"],
    button: { text: "Review this order", url: `${site()}/review`, dynamic: false },
    example: ["1042", "delivered"],
    needed: true,
  },

  order_on_the_way: {
    name: "order_on_the_way",
    category: "UTILITY",
    language: "en",
    body:
      "Your Abu & Beyond order #{{1}} is on its way to {{2}}. Our rider will call on arrival. " +
      "Follow it with the button below.",
    variables: ["order number", "where we are delivering"],
    button: { text: "Track my order", url: `${site()}/o/`, dynamic: true, example: "d32db84e63" },
    example: ["1042", "Hotel Hillock, room 12"],
    needed: false,
  },

  /** Pay-on-delivery: tell them the amount before the rider is at the door. */
  collect_at_door: {
    name: "collect_at_door",
    category: "UTILITY",
    language: "en",
    body:
      "Your Abu & Beyond order #{{1}} is on its way. Please keep {{2}} ready. Our rider takes " +
      "cash or UPI at the door.",
    variables: ["order number", "amount to pay"],
    example: ["1042", "₹598.00"],
    needed: false,
  },
};

/** What to paste into WhatsApp Manager, one template per block. */
export function templateSubmissionText(): string {
  return Object.values(TEMPLATES)
    .map((t) => {
      const lines = [
        `Name:      ${t.name}   (${t.needed ? "submit this one" : "optional"})`,
        `Category:  ${t.category}`,
        `Language:  English (${t.language})`,
        "",
        "Body:",
        t.body,
        "",
        `Variables: ${t.variables.map((v, i) => `{{${i + 1}}} = ${v}`).join("  ·  ")}`,
        `Sample:    ${t.example.map((e, i) => `{{${i + 1}}} = ${e}`).join("  ·  ")}`,
      ];
      if (t.button) {
        lines.push("", `Button:    Visit website · ${t.button.dynamic ? "dynamic" : "static"} · "${t.button.text}"`);
        lines.push(`           URL ${t.button.url}${t.button.dynamic ? `{{1}}   (sample: ${t.button.url}${t.button.example})` : ""}`);
      }
      return lines.join("\n");
    })
    .join(`\n\n${"-".repeat(64)}\n\n`);
}
