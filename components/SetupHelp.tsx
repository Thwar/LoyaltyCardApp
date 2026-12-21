import { SETUP_HELP_TEXT, whatsappLink } from "@/lib/contact";

// "Asesoramiento gratis" line for the steps where new owners tend to get stuck.
export function SetupHelp() {
  return (
    <p className="muted center mt" style={{ lineHeight: 1.55 }}>
      ¿Necesitas ayuda? Te asesoramos gratis.{" "}
      <a href={whatsappLink(SETUP_HELP_TEXT)} target="_blank" rel="noopener noreferrer" style={{ display: "inline-block", padding: "4px 0", fontWeight: 700 }}>
        Escríbenos por WhatsApp
      </a>
    </p>
  );
}
