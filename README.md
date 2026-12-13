# Alessio & Federica • Besties Coupons (PWA + Web Push + WhatsApp)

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
   *(Nota: le chiavi VAPID per le Web Push vengono generate e salvate automaticamente nel database al primo avvio, oppure puoi fissarle opzionalmente con `VAPID_PUBLIC_KEY` e `VAPID_PRIVATE_KEY`.)*

4. **Attivazione Notifiche su Smartphone:**
   - **Android (Chrome):** Apri il link dell'app, accedi e tocca **🔔 Attiva notifiche** in alto (puoi anche installarla da *Aggiungi a schermata Home*).
   - **iPhone (Safari):** Tocca **Condividi → Aggiungi alla schermata Home**, apri l'app dall'icona appena creata e tocca **🔔 Attiva notifiche**.
