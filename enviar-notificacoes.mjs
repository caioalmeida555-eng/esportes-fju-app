// Remetente gratuito das notificações do site Esportes FJU (Web Push).
// Roda no GitHub Actions (grátis em repositório público) de tempos em
// tempos: confere se alguma região publicou recado novo e avisa os
// aparelhos assinados daquela região. Segredos ficam nos Secrets do
// GitHub (FIREBASE_SERVICE_ACCOUNT e VAPID_PRIVATE_KEY) — nunca no site.
import admin from "firebase-admin";
import webpush from "web-push";

const contaServico = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}");
const vapidPublica = process.env.VAPID_PUBLIC_KEY;
const vapidPrivada = process.env.VAPID_PRIVATE_KEY;
if (!contaServico.project_id || !vapidPublica || !vapidPrivada) {
  console.error("Faltam segredos: FIREBASE_SERVICE_ACCOUNT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY.");
  process.exit(1);
}
admin.initializeApp({ credential: admin.credential.cert(contaServico) });
const db = admin.firestore();
webpush.setVapidDetails("https://esportes-fju.web.app", vapidPublica, vapidPrivada);

const estadoRef = db.doc("config/remetentePush");
const estadoSnap = await estadoRef.get();
const primeiraVez = !estadoSnap.exists;
const vistos = primeiraVez ? {} : (estadoSnap.data().regioes || {});

const regioes = await db.collection("regioes").get();
let enviadas = 0, removidas = 0;
for (const doc of regioes.docs) {
  const r = doc.data();
  const ts = r.mensagemTs || 0;
  const jaVisto = vistos[doc.id] || 0;
  if (!primeiraVez && ts > jaVisto && r.mensagem) {
    const assinaturas = await db.collection("assinaturasPush").where("regiaoId", "==", doc.id).get();
    const payload = JSON.stringify({
      titulo: "Mensagem do líder — Esportes FJU",
      corpo: String(r.mensagem).slice(0, 180),
      url: "https://esportes-fju.web.app/"
    });
    for (const a of assinaturas.docs) {
      const dados = a.data();
      try {
        await webpush.sendNotification(
          { endpoint: dados.endpoint, keys: dados.chaves }, payload, { TTL: 86400 });
        enviadas++;
      } catch (e) {
        if (e.statusCode === 404 || e.statusCode === 410) { await a.ref.delete(); removidas++; }
        else console.error("Falha ao enviar para uma assinatura:", e.statusCode || e.message);
      }
    }
    console.log(`Região ${doc.id}: recado novo, ${assinaturas.size} aparelho(s) assinado(s).`);
  }
  vistos[doc.id] = Math.max(jaVisto, ts);
}
await estadoRef.set({ regioes: vistos, ultimaConferencia: Date.now() });
console.log(primeiraVez
  ? "Primeira conferência: recados atuais marcados como vistos (sem enviar nada antigo)."
  : `Conferência pronta. Notificações enviadas: ${enviadas}. Assinaturas vencidas removidas: ${removidas}.`);
