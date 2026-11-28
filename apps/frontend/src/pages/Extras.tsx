import { Link } from "react-router-dom";
import { extrasLinks } from "../data/extrasLinks";

export default function Extras() {
  return (
    <div className="flex flex-col w-full h-full space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight text-brand-white">
          Extras
        </h1>
        <p className="mt-2 text-brand-gray-medium">
          Links e materiais oficiais da LAUF: a comunidade, o código do
          portal, a documentação do Arduino e os guias da Liga.
        </p>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {extrasLinks.map((link) => {
          const Icon = link.icon;
          const content = (
            <>
              <Icon
                className="text-3xl text-brand-purple"
                aria-hidden="true"
              />
              <h2 className="mt-4 text-lg font-bold text-brand-black">
                {link.title}
              </h2>
              <p className="mt-2 text-sm">{link.description}</p>
              <span className="mt-4 inline-block font-semibold text-brand-purple">
                Acessar
              </span>
            </>
          );
          const className =
            "block rounded-2xl border border-brand-gray-medium bg-brand-white p-6 shadow-lg transition hover:border-brand-purple";
          return link.external ? (
            <a
              key={link.href}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className={className}
            >
              {content}
            </a>
          ) : (
            <Link key={link.href} to={link.href} className={className}>
              {content}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
