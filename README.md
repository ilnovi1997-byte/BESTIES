# Alessio & Federica • Besties Coupons

## Deploy su GitHub + Render

1. **Database persistente (Upstash Redis gratuito):**
   - Crea un database gratuito su [upstash.com](https://upstash.com).
   - Copia `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`.

2. **GitHub:**
   - Carica tutti i file di questa cartella in un repository GitHub.

3. **Render:**
   - Crea un nuovo **Web Service** collegato al repository GitHub.
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
   - Nella sezione **Environment Variables** aggiungi:
     - `APP_PIN` = il vostro PIN segreto (es. `1234`)
     - `UPSTASH_REDIS_REST_URL` = URL copiato da Upstash
     - `UPSTASH_REDIS_REST_TOKEN` = Token copiato da Upstash
