import { ApiError, apiRequest } from "../lib/api-client"

/**
 * LE SFU DE CLOUDFLARE, COTE WEB (07/11/2026) — pour les appels de groupe et
 * les reunions que le serveur a places en SFU (reglage de la console).
 *
 * En mesh, chaque participant ouvre une connexion vers chacun des autres. Ici,
 * UNE seule connexion, vers Cloudflare :
 *  1. on y PUBLIE ses pistes (micro, camera) : notre offre, sa reponse ;
 *  2. le serveur previent les autres (trame `sfu_pistes`), qui viennent les
 *     chercher ; on fait de meme pour les leurs (et, en arrivant, pour ceux
 *     qui publient deja) : Cloudflare rend alors SON offre, a laquelle on
 *     repond.
 *
 * Chaque piste recue arrive sous un `mid` que le serveur nous a donne avec le
 * nom de son auteur : c'est ce qui rattache chaque voix et chaque image a un
 * participant.
 *
 * ⚠️ LE JETON DE L'APPLICATION SFU NE QUITTE JAMAIS LE SERVEUR : tout passe par
 * nos routes `/api/sfu/...`.
 *
 * ⚠️ LES NEGOCIATIONS PASSENT UNE PAR UNE (`enFile`). Une connexion WebRTC ne
 * supporte qu'une negociation a la fois.
 *
 * `call-manager.ts` garde sa table de pairs : en SFU, elle se remplit de
 * `PairSfu`, des pairs VIRTUELS qui offrent la meme surface qu'une
 * `PeerSession` et s'adossent tous au meme `MoteurSfuWeb`. Le reste du
 * gestionnaire d'appel ne voit pas la difference.
 */

type Description = { type: "offer" | "answer"; sdp: string }
/** `depuis` : l'ouverture de la session d'ou vient la piste (serveur du 23/12/2026). */
type PisteRecue = { mid: string; userId: string; nom: string; depuis?: number | null }
type PisteDemandee = { userId: string; nom: string }
type PisteDeSalle = { userId: string; nom: string; genre: string; depuis?: number | null }

/** Attente avant de redemander ce qui manque, puis le controle ordinaire. */
const DELAIS_REPRISE_MS = [1000, 2000, 4000, 8000, 10_000]
const CONTROLE_MS = 10_000
/** Echecs de suite (reseau, refus) avant de rouvrir toute la connexion. */
const ECHECS_AVANT_REPRISE = 4

/** L'ancienne connexion reste ouverte le temps que les autres prennent la neuve. */
const RELAIS_MS = 8000

/** Le serveur dit cette connexion perdue : inutile d'insister dessus. */
function aRouvrir(e: unknown): boolean {
  if (!(e instanceof ApiError)) return false
  const code = (e.payload as { error?: { code?: unknown } } | null | undefined)?.error?.code
  return code === "SFU_SESSION_A_ROUVRIR"
}

const attendre = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

/**
 * CE QUI MANQUE : les pistes publiees par ceux qui sont la et qu'on ne recoit
 * pas, ou qu'on recoit d'une session qu'ils ont remplacee depuis.
 */
export function pistesADemander(
  salle: PisteDeSalle[],
  recues: ReadonlyMap<string, ReadonlyMap<string, string>>,
  depuisRecu: ReadonlyMap<string, number>,
  presents: ReadonlySet<string>
): PisteDemandee[] {
  return salle
    .filter((p) => {
      if (!presents.has(p.userId)) return false
      if (!recues.get(p.userId)?.has(p.nom)) return true
      const connu = depuisRecu.get(`${p.userId}/${p.nom}`)
      return connu !== undefined && typeof p.depuis === "number" && p.depuis !== connu
    })
    .map(({ userId, nom }) => ({ userId, nom }))
}

const sfuApi = {
  async creerSession(salle: string): Promise<string> {
    const r = await apiRequest<{ sessionId: string }>("/api/sfu/sessions", { method: "POST", body: { salle } })
    return r.sessionId
  },
  async publier(
    sessionId: string,
    offre: string,
    pistes: Array<{ mid: string; nom: string; genre: string }>
  ): Promise<string> {
    const r = await apiRequest<{ reponse: Description }>(`/api/sfu/sessions/${sessionId}/publier`, {
      method: "POST",
      body: { offre: { type: "offer", sdp: offre }, pistes },
    })
    return r.reponse.sdp
  },
  async recevoir(
    sessionId: string,
    pistes: PisteDemandee[]
  ): Promise<{ offre: string | null; pistes: PisteRecue[] }> {
    const r = await apiRequest<{ offre: Description | null; pistes: PisteRecue[] }>(
      `/api/sfu/sessions/${sessionId}/recevoir`,
      { method: "POST", body: { pistes } }
    )
    return { offre: r.offre?.sdp ?? null, pistes: r.pistes ?? [] }
  },
  async renegocier(sessionId: string, reponse: string): Promise<void> {
    await apiRequest(`/api/sfu/sessions/${sessionId}/renegocier`, {
      method: "PUT",
      body: { reponse: { type: "answer", sdp: reponse } },
    })
  },
  async fermer(sessionId: string, mids: string[]): Promise<string | null> {
    const r = await apiRequest<{ offre: Description | null }>(`/api/sfu/sessions/${sessionId}/fermer`, {
      method: "POST",
      body: { mids },
    })
    return r.offre?.sdp ?? null
  },
  async raccrocher(sessionId: string): Promise<void> {
    await apiRequest(`/api/sfu/sessions/${sessionId}/fermer`, { method: "POST", body: { tout: true } })
  },
  async pistesDeLaSalle(salle: string): Promise<PisteDeSalle[]> {
    const r = await apiRequest<{ pistes: PisteDeSalle[] }>(
      `/api/sfu/salles/${encodeURIComponent(salle)}/pistes`
    )
    return r.pistes ?? []
  },
}

/** Le moteur d'une reunion : demande au serveur AVANT d'entrer. Serveur anterieur → mesh. */
export async function moteurDeLaReunion(meetingId: number): Promise<"mesh" | "sfu"> {
  try {
    const r = await apiRequest<{ moteur?: string }>(`/api/meetings/${meetingId}/moteur`, {
      method: "POST",
      body: {},
    })
    return r.moteur === "sfu" ? "sfu" : "mesh"
  } catch (e) {
    const statut = (e as { status?: number } | null)?.status
    if (statut === 404) return "mesh"
    throw e
  }
}

export class MoteurSfuWeb {
  private pc: RTCPeerConnection | null = null
  private sessionId: string | null = null
  private local: MediaStream | null = null
  private ferme = false
  private demarrage: Promise<void> | null = null
  private file: Promise<void> = Promise.resolve()

  private readonly pairs = new Set<string>()
  private readonly partis = new Set<string>()
  /** Ce que chacun publie : nom de piste → genre. */
  private readonly publiees = new Map<string, Map<string, string>>()
  private readonly auteurDuMid = new Map<string, string>()
  private readonly midsDe = new Map<string, Map<string, string>>()
  private readonly flux = new Map<string, MediaStream>()

  /** Nos pistes publiees : identifiant de piste → nom. */
  private readonly nosPistes = new Map<string, string>()
  private numeroPiste = 0
  private reprises = 0

  /** Pour chaque piste recue, l'ouverture de la session d'ou elle vient. */
  private readonly depuisRecu = new Map<string, number>()
  private minuteur: ReturnType<typeof setTimeout> | null = null
  private essais = 0
  /** Qui montre une image (camera ouverte, ecran partage) ; `null` : inconnu. */
  private imagesAttendues: Set<string> | null = null
  private paquetsVideo = -1
  private echecs = 0
  /** Receptions remplacees, fermees seulement quand la neuve montre son image. */
  private readonly remplacees = new Map<string, string>()
  private reserve: { pc: RTCPeerConnection; session: string | null } | null = null
  private readonly aFermer = new Set<() => void>()

  connexionFaible = false

  constructor(
    /** `call:<id>` ou `meeting:<id>`. */
    readonly salle: string,
    private readonly moi: string,
    private readonly iceServers: RTCIceServer[],
    /** Un flux distant est apparu, a change ou a disparu. */
    private readonly surMaj: () => void,
    /** La connexion vacille (vrai) ou revient (faux), pour tous les pairs. */
    private readonly surReconnexion: (actif: boolean) => void,
    /** Debit video maximal de nos emissions, en bit/s. */
    private readonly debitVideoMax: number
  ) {}

  private enFile<T>(operation: () => Promise<T>): Promise<T> {
    const suite = this.file.then(operation)
    this.file = suite.then(
      () => undefined,
      () => undefined
    )
    return suite
  }

  /** Ouvre la connexion et publie [local] (nul : ecoute seule). Une fois. */
  demarrer(local: MediaStream | null): Promise<void> {
    if (!this.demarrage) {
      this.local = local
      // Un echec ne remonte plus (23/12/2026) : il interrompait l'entree en salle
      // au premier participant, et rien ne recommencait. On reessaie seul.
      this.demarrage = this.enFile(() => this.connecter()).catch((e) => {
        console.warn("[sfu] connexion impossible, nouvel essai", e)
        this.connexionFaible = true
        this.surMaj()
        this.bientot()
      })
    }
    return this.demarrage
  }

  private async connecter(): Promise<void> {
    if (this.ferme || this.pc) return
    const sessionId = await sfuApi.creerSession(this.salle)
    const pc = new RTCPeerConnection({
      // Le STUN de Cloudflare d'abord : c'est vers son reseau que l'on va.
      iceServers: [{ urls: "stun:stun.cloudflare.com:3478" }, ...this.iceServers],
      bundlePolicy: "max-bundle",
    })
    pc.addEventListener("track", (e) => this.surPiste(e))
    pc.addEventListener("connectionstatechange", () => this.surEtat(pc))
    this.pc = pc
    this.sessionId = sessionId

    const local = this.local
    try {
      if (local) await this.publierLocal(local.getTracks())
    } catch (e) {
      // A moitie ouverte, elle bloquait tout nouvel essai (`this.pc` pose).
      this.oublierConnexion()
      throw e
    }
    this.fermerReserve()

    // Ceux qui publient deja : personne ne nous les annoncera.
    try {
      const deja = await sfuApi.pistesDeLaSalle(this.salle)
      for (const p of deja) this.noterPubliee(p.userId, p.nom, p.genre)
      const aRecevoir = deja.filter((p) => !this.partis.has(p.userId)).map(({ userId, nom }) => ({ userId, nom }))
      if (aRecevoir.length > 0 && !(await this.demander(aRecevoir))) return
      this.essais = 0
      this.planifier(CONTROLE_MS)
    } catch (e) {
      console.warn("[sfu] pistes de la salle illisibles", e)
      this.bientot()
    }
  }

  /**
   * ON OUVRE LA NEUVE AVANT DE FERMER L'ANCIENNE (23/12/2026).
   *
   * 🐛 Rouvrir sa connexion pour reparer sa RECEPTION coupait aussi son ENVOI :
   * son image, qui marchait, disparaissait chez tous les autres. Tant qu'elle
   * tient, l'ancienne continue d'envoyer pendant que la neuve se met en place.
   */
  private oublierConnexion() {
    const pc = this.pc
    const session = this.sessionId
    if (pc?.connectionState === "connected" && !this.reserve) this.reserve = { pc, session }
    else {
      pc?.close()
      if (session) void sfuApi.raccrocher(session).catch(() => undefined)
    }
    this.pc = null
    this.sessionId = null
    this.remplacees.clear()
    this.auteurDuMid.clear()
    this.midsDe.clear()
    this.depuisRecu.clear()
    this.nosPistes.clear()
  }

  private fermerReserve() {
    const reserve = this.reserve
    this.reserve = null
    if (!reserve) return
    this.plusTard(() => {
      reserve.pc.close()
      if (reserve.session) void sfuApi.raccrocher(reserve.session).catch(() => undefined)
    }, RELAIS_MS)
  }

  /** Une fermeture differee, faite tout de suite si l'on quitte la salle. */
  private plusTard(action: () => void, ms: number) {
    const faire = () => {
      clearTimeout(minuteur)
      if (this.aFermer.delete(faire)) action()
    }
    const minuteur = setTimeout(faire, ms)
    this.aFermer.add(faire)
  }

  /* ---------- Ce qui manque est redemande (23/12/2026) ---------- */

  private planifier(ms: number) {
    if (this.minuteur) clearTimeout(this.minuteur)
    this.minuteur = this.ferme ? null : setTimeout(() => void this.verifier(), ms)
  }

  /**
   * QUI DOIT ETRE VU (23/12/2026). Une camera fermee peut avoir une ligne que le
   * relais refuse : la redemander sans fin faisait passer TOUS les essais a dix
   * secondes, y compris pour ceux qui filment. Elle ne compte plus comme un
   * manque ; et des qu'une image s'ouvre, on va la chercher tout de suite.
   */
  definirImagesAttendues(ids: string[] | null) {
    const avant = this.imagesAttendues
    this.imagesAttendues = ids ? new Set(ids.filter((id) => id !== this.moi)) : null
    const nouvelles = [...(this.imagesAttendues ?? [])].filter((id) => !avant?.has(id))
    if (nouvelles.some((id) => !this.recoitImage(id)) && this.pc) {
      this.essais = 0
      this.planifier(100)
    }
  }

  private recoitImage(userId: string): boolean {
    const publiees = this.publiees.get(userId)
    return [...(this.midsDe.get(userId)?.keys() ?? [])].some((nom) => publiees?.get(nom) === "video")
  }

  private indispensable({ userId, nom }: PisteDemandee): boolean {
    if (this.publiees.get(userId)?.get(nom) !== "video") return true
    return this.imagesAttendues === null || this.imagesAttendues.has(userId)
  }

  /**
   * MON image part-elle ? `null` : pas encore de quoi le dire. Un navigateur
   * envoie toujours des paquets, meme camera coupee ou ecran immobile (mesure) :
   * aucun paquet entre deux lectures, c'est une ligne muette.
   */
  async envoiVideo(): Promise<{ part: boolean; raison: string } | null> {
    const pc = this.pc
    if (!pc || pc.connectionState !== "connected") {
      this.paquetsVideo = -1
      return null
    }
    let paquets = 0
    let raison = "aucune ligne"
    ;(await pc.getStats()).forEach(
      (r: RTCStats & { kind?: string; packetsSent?: number; qualityLimitationReason?: string }) => {
        if (r.type !== "outbound-rtp" || r.kind !== "video") return
        paquets += r.packetsSent ?? 0
        raison = `limite=${r.qualityLimitationReason ?? "?"}`
      }
    )
    const avant = this.paquetsVideo
    this.paquetsVideo = paquets
    return avant < 0 ? null : { part: paquets !== avant, raison }
  }

  /** Rouvre toute la connexion et republie : le dernier recours d'une ligne muette. */
  republier() {
    this.reprises = 0
    this.paquetsVideo = -1
    void this.reprendre()
  }

  private bientot() {
    const rang = Math.min(this.essais, DELAIS_REPRISE_MS.length - 1)
    this.essais += 1
    this.planifier(DELAIS_REPRISE_MS[rang])
  }

  /**
   * Compare ce que la salle publie a ce qu'on recoit, et va chercher le reste.
   *
   * 🐛 Une reception refusee (le nouveau venu est annonce avant que sa connexion
   * soit prete), une requete coupee ou une annonce perdue n'etaient JAMAIS
   * rejouees : l'image et la voix manquaient jusqu'a ce qu'on sorte et revienne,
   * et ceux qui etaient deja la y perdaient plus souvent que le dernier entre.
   */
  private async verifier(): Promise<void> {
    if (this.ferme) return
    try {
      if (!this.pc) {
        // `connecter` va chercher tout le monde et programme la suite.
        await this.enFile(() => this.connecter())
        return
      }
      if (this.pc.connectionState === "failed") {
        this.reprises = 0
        await this.reprendre()
        return
      }
      const salle = await sfuApi.pistesDeLaSalle(this.salle)
      await this.enFile(async () => {
        const manquent = pistesADemander(salle, this.midsDe, this.depuisRecu, this.pairs)
        for (const p of salle) this.noterPubliee(p.userId, p.nom, p.genre)
        if (manquent.length > 0) {
          this.mettreDeCote(manquent)
          if (!(await this.demander(manquent))) return
        }
        this.essais = 0
        this.planifier(CONTROLE_MS)
      })
    } catch (e) {
      console.warn("[sfu] controle impossible, nouvel essai", e)
      this.bientot()
    }
  }

  /** Recoit [pistes] ; faux s'il en manque, et un nouvel essai est programme. */
  private async demander(pistes: PisteDemandee[]): Promise<boolean> {
    if (!this.pc || pistes.length === 0) return true
    try {
      await this.recevoir(pistes)
      this.echecs = 0
    } catch (e) {
      console.warn("[sfu] reception impossible", e)
      this.echecs += 1
      if (aRouvrir(e) || this.echecs >= ECHECS_AVANT_REPRISE) {
        this.echecs = 0
        this.reprises = 0
        void this.reprendre()
        return false
      }
    }
    this.fermerRemplacees()
    const complet = pistes.every(
      (p) => this.midsDe.get(p.userId)?.has(p.nom) || !this.indispensable(p)
    )
    if (!complet) this.bientot()
    return complet
  }

  /** Marque ces pistes a redemander ; l'ancienne reste a l'ecran d'ici la. */
  private mettreDeCote(pistes: PisteDemandee[]) {
    for (const { userId, nom } of pistes) {
      const mid = this.midsDe.get(userId)?.get(nom)
      if (!mid) continue
      this.midsDe.get(userId)?.delete(nom)
      const cle = `${userId}/${nom}`
      if (!this.remplacees.has(cle)) this.remplacees.set(cle, mid)
    }
  }

  private fermerRemplacees() {
    const mids: string[] = []
    for (const [cle, mid] of this.remplacees) {
      const [userId, nom] = cle.split("/")
      if (!this.midsDe.get(userId)?.has(nom)) continue
      this.remplacees.delete(cle)
      mids.push(mid)
    }
    if (mids.length === 0) return
    const pc = this.pc
    this.plusTard(() => {
      if (this.ferme || pc !== this.pc) return
      for (const m of mids) this.auteurDuMid.delete(m)
      void this.enFile(() => this.fermerMids(mids))
    }, RELAIS_MS)
  }

  /** La reponse a l'offre du relais : perdue, la connexion resterait bancale. */
  private async repondre(pc: RTCPeerConnection, sessionId: string, offre: string): Promise<void> {
    try {
      await pc.setRemoteDescription({ type: "offer", sdp: offre })
      const reponse = await pc.createAnswer()
      await pc.setLocalDescription(reponse)
      const sdp = pc.localDescription?.sdp ?? reponse.sdp ?? ""
      for (let essai = 0; ; essai++) {
        try {
          await sfuApi.renegocier(sessionId, sdp)
          return
        } catch (e) {
          if (essai >= 2 || this.ferme) throw e
          await attendre(500 * (essai + 1))
        }
      }
    } catch (e) {
      // Les deux cotes ne sont plus d'accord : seule une connexion neuve repare.
      if (!this.ferme && pc === this.pc) void this.reprendre()
      throw e
    }
  }

  private noterPubliee(userId: string, nom: string, genre: string) {
    let m = this.publiees.get(userId)
    if (!m) {
      m = new Map()
      this.publiees.set(userId, m)
    }
    m.set(nom, genre)
  }

  private async publierLocal(pistes: MediaStreamTrack[]): Promise<void> {
    const pc = this.pc
    const sessionId = this.sessionId
    if (!pc || !sessionId || pistes.length === 0) return
    const flux = this.local ?? new MediaStream(pistes)

    const nouvelles: Array<{ piste: MediaStreamTrack; transceiver: RTCRtpTransceiver; nom: string }> = []
    for (const piste of pistes) {
      if (this.nosPistes.has(piste.id)) continue
      const transceiver = pc.addTransceiver(piste, { direction: "sendonly", streams: [flux] })
      let nom: string = piste.kind
      while ([...this.nosPistes.values()].includes(nom)) nom = `${piste.kind}${++this.numeroPiste}`
      this.nosPistes.set(piste.id, nom)
      nouvelles.push({ piste, transceiver, nom })
    }
    if (nouvelles.length === 0) return

    const offre = await pc.createOffer()
    await pc.setLocalDescription(offre)
    const declarees = nouvelles
      .filter((n) => n.transceiver.mid)
      .map((n) => ({ mid: n.transceiver.mid as string, nom: n.nom, genre: n.piste.kind }))
    const reponse = await sfuApi.publier(sessionId, pc.localDescription?.sdp ?? offre.sdp ?? "", declarees)
    await pc.setRemoteDescription({ type: "answer", sdp: reponse })
    await this.reglerEmission(nouvelles.map((n) => n.transceiver.sender))
  }

  /** Son prioritaire, video plafonnee a la qualite de l'appel — comme le mesh. */
  private async reglerEmission(emetteurs: RTCRtpSender[]) {
    for (const emetteur of emetteurs) {
      const nature = emetteur.track?.kind
      if (!nature) continue
      try {
        const p = emetteur.getParameters()
        if (!p.encodings || p.encodings.length === 0) p.encodings = [{}]
        for (const e of p.encodings) {
          if (nature === "audio") {
            e.priority = "high"
            e.networkPriority = "high"
          } else {
            e.maxBitrate = this.debitVideoMax
            e.priority = "low"
            e.networkPriority = "low"
          }
        }
        await emetteur.setParameters(p)
      } catch {
        // Un navigateur qui refuse un reglage garde son comportement par defaut.
      }
    }
  }

  /** Les `mid` sont notes AVANT d'appliquer l'offre : les pistes arrivent pendant. */
  private async recevoir(pistes: PisteDemandee[]): Promise<void> {
    const pc = this.pc
    const sessionId = this.sessionId
    if (!pc || !sessionId || pistes.length === 0) return
    const r = await sfuApi.recevoir(sessionId, pistes)
    for (const p of r.pistes) {
      this.auteurDuMid.set(p.mid, p.userId)
      let m = this.midsDe.get(p.userId)
      if (!m) {
        m = new Map()
        this.midsDe.set(p.userId, m)
      }
      m.set(p.nom, p.mid)
      const cle = `${p.userId}/${p.nom}`
      if (typeof p.depuis === "number") this.depuisRecu.set(cle, p.depuis)
      else this.depuisRecu.delete(cle)
    }
    if (r.offre) await this.repondre(pc, sessionId, r.offre)
  }

  private surPiste(e: RTCTrackEvent) {
    const mid = e.transceiver?.mid
    const auteur = mid ? this.auteurDuMid.get(mid) : undefined
    if (!auteur) {
      console.warn(`[sfu] piste recue sans auteur connu (mid=${mid})`)
      return
    }
    // Une image s'affiche deja : on ne la remplace que par une image qui arrive
    // vraiment, sans quoi la photo clignoterait entre les deux.
    const enPlace = this.flux
      .get(auteur)
      ?.getTracks()
      .some((t) => t.kind === e.track.kind && t.readyState === "live" && !t.muted)
    if (enPlace) void this.poserQuandPrete(auteur, mid as string, e)
    else this.poserPiste(auteur, e)
  }

  /** Attend la premiere image DECODEE (ou les premiers sons), sept secondes au plus. */
  private async poserQuandPrete(auteur: string, mid: string, e: RTCTrackEvent): Promise<void> {
    const pc = this.pc
    const limite = Date.now() + RELAIS_MS - 1000
    const arrivee = async () => {
      let recu = 0
      ;(await e.receiver.getStats()).forEach(
        (r: RTCStats & { framesDecoded?: number; packetsReceived?: number }) => {
          if (r.type !== "inbound-rtp") return
          recu += (e.track.kind === "video" ? r.framesDecoded : r.packetsReceived) ?? 0
        }
      )
      return recu > 0
    }
    while (Date.now() < limite && !(await arrivee().catch(() => true))) await attendre(150)
    // Remplacee entre-temps par une connexion plus recente : elle ne compte plus.
    if (this.ferme || pc !== this.pc || this.auteurDuMid.get(mid) !== auteur) return
    this.poserPiste(auteur, e)
  }

  private poserPiste(auteur: string, e: RTCTrackEvent) {
    // Un flux par participant, voix et image reunies : comme une PeerSession.
    let cible = this.flux.get(auteur)
    if (!cible) {
      cible = new MediaStream()
      this.flux.set(auteur, cible)
    }
    // 🐛 L'OBJET, PAS L'IDENTIFIANT (23/12/2026) : apres une reprise, la piste
    // neuve peut porter le meme identifiant que l'ancienne, terminee. Comparees
    // par identifiant, la neuve passait pour deja la et l'image restait morte.
    for (const ancienne of cible.getTracks()) {
      if (ancienne.kind === e.track.kind && ancienne !== e.track) cible.removeTrack(ancienne)
    }
    if (!cible.getTracks().includes(e.track)) cible.addTrack(e.track)
    // Une nouvelle instance : React voit le changement de flux.
    this.flux.set(auteur, new MediaStream(cible.getTracks()))
    this.surMaj()
  }

  private surEtat(pc: RTCPeerConnection) {
    if (pc !== this.pc) return
    if (pc.connectionState === "connected") {
      this.reprises = 0
      if (this.connexionFaible) {
        this.connexionFaible = false
        this.surReconnexion(false)
        this.surMaj()
      }
    } else if (pc.connectionState === "disconnected") {
      this.connexionFaible = true
      this.surReconnexion(true)
      this.surMaj()
    } else if (pc.connectionState === "failed") {
      void this.reprendre()
    }
  }

  /** Connexion perdue : nouvelle session, republication, nouvelles receptions. */
  private async reprendre(): Promise<void> {
    if (this.ferme || this.reprises >= 3) return
    this.reprises += 1
    this.connexionFaible = true
    this.surReconnexion(true)
    this.surMaj()
    await this.enFile(async () => {
      this.oublierConnexion()
      try {
        await this.connecter()
      } catch (e) {
        console.warn(`[sfu] reprise ${this.reprises} impossible`, e)
        this.bientot()
      }
    })
  }

  relancer() {
    if (this.pc?.connectionState === "connected") return
    void this.reprendre()
  }

  /** Note que [userId] est attendu, sans rien demander encore. */
  connaitrePair(userId: string) {
    if (userId !== this.moi) this.pairs.add(userId)
  }

  /** [userId] est dans l'appel. Revenu apres un depart : on recherche ses pistes. */
  async ajouterPair(userId: string): Promise<void> {
    if (userId === this.moi) return
    this.pairs.add(userId)
    const revenu = this.partis.delete(userId)
    const connues = this.publiees.get(userId)
    if (revenu && connues && connues.size > 0) {
      await this.enFile(() => this.demander([...connues.keys()].map((nom) => ({ userId, nom }))))
    }
  }

  async retirerPair(userId: string): Promise<void> {
    this.pairs.delete(userId)
    this.partis.add(userId)
    this.flux.delete(userId)
    const mids = [...(this.midsDe.get(userId)?.values() ?? [])]
    for (const [cle, mid] of this.remplacees) {
      if (!cle.startsWith(`${userId}/`)) continue
      this.remplacees.delete(cle)
      mids.push(mid)
    }
    this.midsDe.delete(userId)
    for (const m of mids) this.auteurDuMid.delete(m)
    this.surMaj()
    if (mids.length > 0) await this.enFile(() => this.fermerMids(mids))
  }

  /**
   * Trame `sfu_pistes`. Une nouvelle annonce remplace la precedente (l'auteur
   * a pu se reconnecter avec une nouvelle session) : les anciennes receptions
   * sont fermees d'abord.
   */
  async surPistes(trame: Record<string, unknown>): Promise<void> {
    if (this.ferme || trame.salle !== this.salle) return
    const auteur = String(trame.userId ?? "")
    if (!auteur || auteur === this.moi) return
    const pistes: PisteDemandee[] = []
    for (const p of (trame.pistes as Array<{ nom?: unknown; genre?: unknown }> | undefined) ?? []) {
      const nom = String(p.nom ?? "")
      if (!nom) continue
      this.noterPubliee(auteur, nom, String(p.genre ?? "audio"))
      pistes.push({ userId: auteur, nom })
    }
    if (pistes.length === 0 || this.partis.has(auteur) || !this.pc) return
    await this.enFile(async () => {
      this.mettreDeCote(pistes)
      await this.demander(pistes)
    })
  }

  private async fermerMids(mids: string[]): Promise<void> {
    const pc = this.pc
    const sessionId = this.sessionId
    if (!pc || !sessionId || mids.length === 0) return
    try {
      const offre = await sfuApi.fermer(sessionId, mids)
      if (offre) await this.repondre(pc, sessionId, offre)
    } catch (e) {
      console.warn("[sfu] fermeture de pistes impossible", e)
    }
  }

  fluxDe(userId: string): MediaStream | null {
    return this.flux.get(userId) ?? null
  }

  /**
   * Une piste locale a emettre (micro accorde en cours de reunion, passage en
   * video). Idempotent : appele une fois PAR PAIR par le gestionnaire d'appel,
   * elle n'est publiee qu'une fois. Vrai si elle vient d'etre publiee.
   */
  async ajouterPiste(piste: MediaStreamTrack, flux: MediaStream): Promise<boolean> {
    this.local = flux
    if (this.nosPistes.has(piste.id)) return false
    if (!this.pc) {
      await this.demarrer(flux)
      return true
    }
    // 🐛 UNE SEULE LIGNE VIDEO PAR PERSONNE (24/12/2026). Camera refusee a
    // l'entree, ecran partage puis arrete, « Reessayer » : la camera ouvrait une
    // DEUXIEME ligne. Les autres passaient dessus, et le partage suivant repartait
    // sur la premiere : ils regardaient une ligne morte, donc un cadre noir.
    if (piste.kind === "video" && this.emetteurVideo(this.pc)) {
      await this.remplacerVideo(piste)
      return true
    }
    await this.enFile(() => this.publierLocal([piste]))
    return true
  }

  /**
   * Remplace notre image (camera retournee, partage d'ecran) ou la coupe
   * (`null`). Un emetteur video existe : `replaceTrack`, sans renegociation.
   * Sinon la piste est publiee comme une nouvelle. Idempotent.
   */
  async remplacerVideo(piste: MediaStreamTrack | null): Promise<void> {
    const pc = this.pc
    if (!pc) return
    const emetteur = this.emetteurVideo(pc)
    if (emetteur) {
      if (emetteur.track?.id === piste?.id) return
      await emetteur.replaceTrack(piste)
      if (piste) this.nosPistes.set(piste.id, this.nomDeLaLigneVideo() ?? "video")
      return
    }
    if (piste) await this.ajouterPiste(piste, this.local ?? new MediaStream([piste]))
  }

  /** Notre ligne video, meme vide (camera coupee, partage termine). */
  private emetteurVideo(pc: RTCPeerConnection): RTCRtpSender | undefined {
    return pc
      .getTransceivers()
      .find((t) => t.direction === "sendonly" && (t.sender.track?.kind === "video" || this.estLigneVideo(t)))?.sender
  }

  private estLigneVideo(t: RTCRtpTransceiver): boolean {
    return t.receiver.track?.kind === "video"
  }

  private nomDeLaLigneVideo(): string | null {
    for (const nom of this.nosPistes.values()) if (nom.startsWith("video")) return nom
    return null
  }

  /** Qui parle : `inbound-rtp` par `mid`, `media-source` pour notre micro. */
  async niveauxAudio(moiCle: string, micOn: boolean): Promise<Map<string, number> | null> {
    const pc = this.pc
    if (!pc) return null
    const niveaux = new Map<string, number>()
    const rapports = await pc.getStats()
    rapports.forEach((r: RTCStats & { kind?: string; audioLevel?: number; mid?: string }) => {
      if (r.kind !== "audio" || typeof r.audioLevel !== "number") return
      if (r.type === "inbound-rtp") {
        const auteur = r.mid ? this.auteurDuMid.get(r.mid) : undefined
        if (auteur) niveaux.set(auteur, r.audioLevel)
      } else if (r.type === "media-source") {
        niveaux.set(moiCle, micOn ? r.audioLevel : 0)
      }
    })
    return niveaux
  }

  fermer() {
    this.ferme = true
    if (this.minuteur) clearTimeout(this.minuteur)
    this.minuteur = null
    this.fermerReserve()
    for (const faire of [...this.aFermer]) faire()
    const session = this.sessionId
    this.sessionId = null
    if (session) void sfuApi.raccrocher(session).catch(() => undefined)
    this.pc?.close()
    this.pc = null
    this.flux.clear()
  }
}

type SignalControle = { kind?: string; enabled?: boolean }

/**
 * Un pair VIRTUEL : la surface d'une `PeerSession`, adossee au moteur SFU
 * commun. Les petits messages de controle (camera coupee, passage en video)
 * passent toujours par le socket, de pair a pair.
 */
export class PairSfu {
  cameraDistanteActive = true

  constructor(
    private readonly peerId: string,
    private readonly moteur: MoteurSfuWeb,
    private readonly fluxLocal: () => MediaStream | null,
    private readonly envoyer: (signal: SignalControle) => void,
    private readonly surPassageVideo: (peerId: string) => void,
    private readonly surCamera: () => void
  ) {}

  async start(): Promise<void> {
    // Connu AVANT la connexion : une verification lancee entre-temps le croyait
    // absent et remettait la recherche de ses pistes a dix secondes.
    this.moteur.connaitrePair(this.peerId)
    await this.moteur.demarrer(this.fluxLocal())
    await this.moteur.ajouterPair(this.peerId)
  }

  get remoteStream(): MediaStream | null {
    return this.moteur.fluxDe(this.peerId)
  }

  get connexionFaible(): boolean {
    return this.moteur.connexionFaible
  }

  /** Pas de connexion propre : « qui parle » se lit sur le moteur. */
  get connexion(): RTCPeerConnection | null {
    return null
  }

  async handleSignal(signal: SignalControle): Promise<void> {
    if (signal?.kind === "video_upgrade") this.surPassageVideo(this.peerId)
    else if (signal?.kind === "camera_state") {
      this.cameraDistanteActive = signal.enabled !== false
      this.surCamera()
    }
    // Offre, reponse, candidat ICE : rien de pair a pair en SFU.
  }

  close() {
    void this.moteur.retirerPair(this.peerId)
  }

  envoyerEtatCamera(active: boolean) {
    this.envoyer({ kind: "camera_state", enabled: active })
  }

  annoncerPassageVideo() {
    this.envoyer({ kind: "video_upgrade" })
  }

  async ajouterVideo(piste: MediaStreamTrack, flux: MediaStream): Promise<void> {
    await this.moteur.ajouterPiste(piste, flux)
  }

  ajouterPisteLocale(piste: MediaStreamTrack, flux: MediaStream): Promise<boolean> {
    return this.moteur.ajouterPiste(piste, flux)
  }

  /** La publication a deja eu lieu dans le moteur. */
  async renegocier(): Promise<void> {}

  /** Toujours faux : rien a renegocier de pair a pair. */
  async replaceVideoTrack(piste: MediaStreamTrack | null): Promise<boolean> {
    await this.moteur.remplacerVideo(piste)
    return false
  }

  relancerApresChangementDeReseau() {
    this.moteur.relancer()
  }
}
