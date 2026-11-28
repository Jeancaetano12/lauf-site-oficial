import type { IconType } from "react-icons";
import { FaBookOpen, FaDiscord, FaGithub, FaMicrochip } from "react-icons/fa";

export interface ExtraLink {
  title: string;
  description: string;
  href: string;
  external: boolean;
  icon: IconType;
}

export const extrasLinks: ExtraLink[] = [
  {
    title: "Discord da LAUF",
    description:
      "Entre na comunidade da Liga para tirar dúvidas, acompanhar avisos e participar das atividades.",
    href: "https://discord.gg/lauf",
    external: true,
    icon: FaDiscord,
  },
  {
    title: "GitHub do Portal",
    description:
      "Veja o código-fonte do portal, abra issues e contribua com o projeto.",
    href: "https://github.com/Jeancaetano12/lauf-site-oficial",
    external: true,
    icon: FaGithub,
  },
  {
    title: "Documentação do Arduino",
    description:
      "Referência oficial do Arduino para consulta durante os projetos e as aulas.",
    href: "https://docs.arduino.cc/",
    external: true,
    icon: FaMicrochip,
  },
  {
    title: "Guias da Liga",
    description: "Acesse as aulas e os materiais de estudo da Liga.",
    href: "/aulas",
    external: false,
    icon: FaBookOpen,
  },
];
