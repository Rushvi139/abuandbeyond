// Prints the message templates to paste into WhatsApp Manager.
// Usage: npm run wa:templates
import { templateSubmissionText } from "../src/lib/whatsapp/templates";

console.log(`
Submit these where your WhatsApp number is connected: MSG91 -> WhatsApp ->
Templates, or WhatsApp Manager -> Message templates if you connect directly to Meta.
Choose UTILITY for each. Only the first two are needed. The same list is in
Admin -> WhatsApp.
`);
console.log(templateSubmissionText());
