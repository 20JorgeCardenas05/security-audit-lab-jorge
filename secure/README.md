# Versión Mitigada — `secure/`

Implementación corregida que neutraliza las 7 vulnerabilidades del laboratorio.

## Mapeo vulnerabilidad → mitigación

| Vuln | Mitigación |
|------|-----------|
| V1 SQL Injection / bypass | `POST /login` con body, `bcrypt.compare` constant-time, JWT en cookie HttpOnly+SameSite=Strict, validación con `zod`, rate-limit 10/15min |
| V2 Info disclosure `/users` | `authRequired` + `adminRequired`, respuesta sin hashes |
| V3 Escritura insegura `/save` | Validación `zod.strict()`, `bcrypt.hash(pw,12)`, `writeFileSync` con array completo, auth admin |
| V4 Stack trace | Handler global oculta `stack` salvo `NODE_ENV!=production` |
| V5 XSS | `textContent` siempre; respuestas estructuradas JSON |
| V6 Admin sin auth | `authRequired` + `adminRequired` y payload sin credenciales |
| V7 Path traversal | Whitelist `Set` + `path.resolve` + check de prefijo |

Hardening adicional: `helmet` (CSP, no-referrer, COEP), `body-parser` con `limit:'10kb'`, sanitización de logs, sin credenciales en URL ni en `activity.log`.

## Uso

```bash
cd secure
cp .env.example .env       # editar JWT_SECRET
npm i express bcrypt jsonwebtoken helmet express-rate-limit zod cookie-parser
node -e "require('bcrypt').hash('admin_pwd_real',12).then(console.log)"  # genera hashes para users.json
NODE_ENV=production node server.js
```
