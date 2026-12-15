# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## Local development

Run `npm run dev` from this folder. Vite forwards `/api` requests to the deployed API by default. For sign-in, the API must allow the exact URL shown by Vite, including its port. If Vite moves from port 5173 to 5174, those are different origins.

To use a local backend instead, create `.env.local` in this folder with:

```dotenv
BRIEFREADY_API_PROXY_TARGET=http://127.0.0.1:8000
```

Start the backend at that address, allow the frontend's exact origin in its configuration, and restart Vite. Keep `VITE_API_URL` unset to use Vite's same-origin proxy.

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.
