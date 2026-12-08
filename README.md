# Sintryo · FaultGrid — Gestão de Inventário de Máquinas com Defeito

Dashboard moderno com **Vite + React + TypeScript**, **GSAP**, **Modo Dark/Light**, **Cards Interativos (3D Tilt + Spotlight)**, **Node.js (Express)** e **Supabase**.

## Usuário de Teste
- **E-mail:** `inventario@sintryo.com`
- **Senha:** `Sintryo@2026`

## Como executar localmente

1. **Instalar dependências:**
   ```bash
   npm install
   ```

2. **Rodar Frontend (Vite) + Backend (Node API) juntos:**
   ```bash
   npm run dev:full
   ```
   - Frontend: `http://localhost:5173`
   - API Node: `http://localhost:3001/api/health`

## Conectar ao Supabase

1. Crie um projeto no Supabase e execute o SQL em `supabase/schema.sql` no **SQL Editor**.
2. Copie `.env.example` para `.env` e preencha `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`.
3. Crie o usuário de teste `inventario@sintryo.com` e popule os dados iniciais rodando:
   ```bash
   npm run seed
   ```
