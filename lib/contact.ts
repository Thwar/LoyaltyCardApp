// SoyCasero's public contact points, shared by the site, the dashboard and the emails.
// WhatsApp (+591 75983004): questions, plan activation and free setup help.
const WHATSAPP_NUMBER = "59175983004";
export const WHATSAPP_DISPLAY = `+${WHATSAPP_NUMBER.slice(0, 3)} ${WHATSAPP_NUMBER.slice(3)}`;
export const whatsappLink = (text: string) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

export const SETUP_HELP_TEXT = "Hola, quiero asesoramiento gratis para empezar con SoyCasero.";

export const FACEBOOK_URL = "https://www.facebook.com/SoyCasero";
export const INSTAGRAM_URL = "https://www.instagram.com/soycasero.bo/";
