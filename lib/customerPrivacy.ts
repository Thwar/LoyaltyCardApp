import "server-only";
import { FieldValue } from "firebase-admin/firestore";

// Wipes a customer's personal data from their card when the business account is deleted
// (by the owner or from god mode). The card itself stays so stamp history adds up.
export const customerPiiScrub = () => ({
  customerName: "",
  customerEmail: "",
  customerPhone: "",
  birthday: FieldValue.delete(),
});
