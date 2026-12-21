"use client";

import { useContext, useRef, useState } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { useAuth } from "../context/AuthContext";
import { FaHandSparkles, FaShieldAlt } from "react-icons/fa";
import { FiLogOut } from "react-icons/fi";
import { formatarNomeCurso, formatarTelefone } from "../utils/formatters";
import ModalConfirmarSaida from "./ModalConfirmarSaida";

export default function BoasVindas() {
    const { user, logout } = useAuth();
    const queryClient = useContext(QueryClientContext);
    const [isLogoutModalOpen, setIsLogoutModalOpen] = useState(false);
    const [isLoggingOut, setIsLoggingOut] = useState(false);
    const triggerLogoutRef = useRef<HTMLButtonElement | null>(null);

    const handleConfirmSair = async () => {
        if (isLoggingOut) {
            return;
        }
        setIsLoggingOut(true);
        try {
            await logout();
        } finally {
            queryClient?.clear();
            setIsLoggingOut(false);
            setIsLogoutModalOpen(false);
        }
    };
    return (
        <div className="flex flex-col items-center justify-center bg-brand-gray-light rounded-2xl shadow-xl p-8 max-w-lg text-center border-t-4 border-brand-purple">
            <div className="bg-brand-purple/10 p-4 rounded-full mb-4">
                <FaHandSparkles className="text-4xl text-brand-purple" />
            </div>

            <h1 className="text-3xl font-bold text-brand-black mb-2">
                Bem-vindo(a), {user?.nome}!
            </h1>

            <p className="text-brand-text mb-6 text-black">
                Seu cadastro foi realizado com os seguintes dados:
                <br />
                <strong>Email:</strong> {user?.email}
                <br />
                <strong>Matrícula:</strong> {user?.matricula}
                <br />
                <strong>Cargo:</strong> {user?.cargo}
                <br />
                <strong>Curso:</strong> {formatarNomeCurso(user?.curso)}
                <br />
                <strong>Telefone:</strong> {formatarTelefone(user?.telefone)}
                <br />
                <br />
                <span className="font-semibold text-red-700">Notou algo errado? Entre em contato no grupo do whatsapp da liga para corrigirmos!</span>
            </p>

            <div className="flex flex-col items-center p-5 bg-brand-gray-medium/50 rounded-xl border border-brand-gray-medium">
                <FaShieldAlt className="text-3xl text-brand-purple mb-3" />
                <p className="text-sm text-black text-brand-text font-medium leading-relaxed">
                    Fique tranquilo(a): <strong>seu acesso já está garantido!</strong>
                    <br />
                    No momento estamos construindo o nosso sistema. Logo traremos muitas novidades e funcionalidades incríveis para você.
                </p>
            </div>

            <button
                ref={triggerLogoutRef}
                type="button"
                disabled={isLoggingOut}
                className="cursor-pointer inline-flex items-center justify-center gap-2 bg-brand-purple text-white px-8 py-2 rounded-lg mt-4 hover:bg-brand-purple-hover transition-colors motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-brand-purple focus-visible:ring-offset-2 focus-visible:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={() => setIsLogoutModalOpen(true)}
            >
                <FiLogOut aria-hidden="true" />
                Sair
            </button>

            <ModalConfirmarSaida
                isOpen={isLogoutModalOpen}
                onClose={() => setIsLogoutModalOpen(false)}
                onConfirm={() => void handleConfirmSair()}
                isLoading={isLoggingOut}
                triggerRef={triggerLogoutRef}
            />
        </div>
    );
}