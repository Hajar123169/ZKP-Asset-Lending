"""Groupe 10 • Graphiques de la V1 de prêt sans ZKP (Matplotlib et Python 3).

Depuis ethereum-v1 :
    python3 scripts/graphiques-v1.py
    python3 scripts/graphiques-v1.py resultats-v1/campagne-...
Le programme lit uniquement essais.csv et synthese.csv. Aucun prêt n'est rejoué.
"""
import argparse
import csv
from datetime import datetime
import math
from pathlib import Path
from statistics import median
import sys

try:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.ticker import MaxNLocator, FuncFormatter
except ModuleNotFoundError:
    sys.exit("Matplotlib est absent. Sous Ubuntu, installe python3-matplotlib ou utilise un environnement virtuel.")

BLEU = "#184371"
ENCRE = "#142F49"
VERT = "#007B73"
ORANGE = "#B64C1F"
TEXTE = "#476077"
GRIS = "#DFE7EB"
LEGER = "#AAC2D1"
VIOLET = "#5543A7"
PREFIXE = "mediane_des_essais_"
plt.rcParams.update({"font.family":"DejaVu Sans","font.size":11.5,"text.color":ENCRE,
                     "axes.labelcolor":TEXTE, "xtick.color":TEXTE,"ytick.color":TEXTE,
                     "axes.spines.top":False, "axes.spines.right":False,"axes.spines.left":False,
                     "axes.edgecolor":GRIS,"figure.facecolor":"white", "savefig.facecolor":"white",
                     "pdf.fonttype":42, "svg.fonttype":"none"})

def fr(x, n=2):
    return f"{float(x):,.{n}f}".replace(",", " ").replace(".", ",")

def lire(f):
    if not f.is_file():
        raise ValueError(f"Fichier introuvable : {f}")
    with f.open("r", encoding="utf-8-sig", newline="") as flux:
        t=flux.read(4000)
        flux.seek(0)
        sep=";" if t.partition("\n")[0].count(";")>t.partition("\n")[0].count(",") else ","
        return list(csv.DictReader(flux, delimiter=sep))

def nombre(l,cle):
    brut=l.get(cle)
    if brut is None or not brut.strip():
        raise ValueError("Colonne absente ou vide : "+cle)
    valeur=float(brut.strip().replace(",","."))
    if not math.isfinite(valeur):
        raise ValueError("Valeur non numérique : "+cle)
    return valeur

def controle(d):
    # Contrôles sur le nombre d'essais, les totaux et la médiane par indicateur.
    s=sorted(lire(d/"synthese.csv"), key=lambda l:nombre(l,"cible_par_s"))
    e=lire(d/"essais.csv")
    charges=[int(nombre(l,"cible_par_s")) for l in s]
    if charges!=[1,5,10,25,50] or len(e)!=15:
        raise ValueError("La campagne V1 doit comporter 15 essais, répartis sur 1, 5, 10, 25 et 50 demandes/s.")
    groupes=[]
    for c,b in zip(charges,s):
        g=[l for l in e if nombre(l,"cible_par_s")==c]
        if sorted(nombre(l,"repetition") for l in g)!=[1,2,3] or nombre(b,"essais")!=3:
            raise ValueError(f"Vérifie les répétitions à {c} demandes/s.")
        for l in g:
            if l.get("operation","borrowAsset")!="borrowAsset" or l.get("configuration","Ethereum_Hardhat_sans_ZKP")!="Ethereum_Hardhat_sans_ZKP":
                raise ValueError("Cette analyse concerne uniquement borrowAsset sur Hardhat sans ZKP.")
            if nombre(l,"fenetre_s")!=60 or nombre(l,"demandes")!=c*60:
                raise ValueError("Vérifie la durée des essais. Le pilote ne fait pas partie de cette campagne.")
            if nombre(l,"confirmees_final")+nombre(l,"echecs")!=nombre(l,"demandes"):
                raise ValueError("Incohérence dans les succès et les échecs.")
            if not 0<=nombre(l,"confirmees_fenetre")<=nombre(l,"confirmees_final") or abs(nombre(l,"debit_fenetre_tps")-nombre(l,"confirmees_fenetre")/60)>.00011:
                raise ValueError("Incohérence entre le débit et les confirmations dans la fenêtre.")
        for k in ["demandes","confirmees_final","echecs"]:
            if sum(nombre(l,k) for l in g)!=nombre(b,k):
                raise ValueError(f"Le total de {k} diffère à {c} demandes/s.")
        if sum(nombre(l,"confirmees_final")-nombre(l,"confirmees_fenetre") for l in g)!=nombre(b,"tardives"):
            raise ValueError("Le total des confirmations tardives diffère.")
        if abs(100*nombre(b,"confirmees_final")/nombre(b,"demandes")-nombre(b,"succes_global_pct"))>.00011:
            raise ValueError("Le taux de réussite doit être recalculé.")
        for k in ["debit_fenetre_tps","latence_moy_ms","latence_p95_ms","gas_moyen",
                  "delai_appel_moy_ms","rss_depart_mio","rss_pic_observe_mio","cpu_equivalent_un_coeur_pct","attente_locale_moy_ms"]:
            if k in g[0]:
                if abs(median(nombre(l,k) for l in g)-nombre(b,PREFIXE+k))>.00011:
                    raise ValueError(f"La médiane de {k} diffère pour {c} demandes/s.")
        groupes.append(g)
    print(f"{len(e)} essais vérifiés, {sum(int(nombre(l,'confirmees_final')) for l in e)} emprunts confirmés.")
    if "cpu_equivalent_un_coeur_pct" not in e[0]:
        print("Extrait des captures. Mémoire et CPU viennent uniquement de la synthèse.")
    return charges,s,groupes

def base(titre,sous,unite,texte_x="Charge demandée (demandes/s)"):
    fig=plt.figure(figsize=(10.4,4.65))
    fig.text(.052,.903,titre,fontsize=18.3,weight="bold")
    fig.text(.052,.834,sous,fontsize=11.3,color=TEXTE)
    ax=fig.add_axes([.105,.185,.85,.55])
    ax.set_xlabel(texte_x,labelpad=8,fontsize=11)
    ax.set_ylabel(unite,labelpad=10,fontsize=11)
    ax.tick_params(length=0,pad=7)
    ax.set_axisbelow(True)
    ax.grid(axis="y",color=GRIS,lw=.82)
    return fig,ax

def categories(ax,charges):
    ax.set_xlim(-.54,len(charges)-.46)
    ax.set_xticks(range(len(charges)))
    ax.set_xticklabels([str(c) for c in charges])

def sauver(fig,sortie,nom):
    fig.savefig(sortie/(nom+".png"),dpi=215)
    fig.savefig(sortie/(nom+".svg"))
    plt.close(fig)

def generer(d,sortie):
    charges,s,groupes=controle(d)
    sortie.mkdir(parents=True,exist_ok=True)
    def serie(k):
        return [nombre(l,PREFIXE+k) for l in s]
    x=list(range(len(s)))

    # Le débit conserve un axe numérique, la diagonale indique l'égalité débit = cadence.
    fig,ax=base("Débit confirmé pendant les 60 secondes",
                "Les points donnent la médiane des trois essais. La diagonale indique le débit visé.",
                "Débit (transactions/s)")
    ax.set_xlim(-.7,53)
    ax.set_ylim(-.6,55)
    ax.set_xticks([1,5,10,20,25,30,40,50])
    ax.set_yticks([0,10,20,30,40,50])
    ax.plot([0,52],[0,52],lw=1.9,color="#7992A6",ls=(0,(4,3)))
    debit=serie("debit_fenetre_tps")
    ax.scatter(charges,debit,s=130,c=VERT,edgecolors="white",linewidths=1.6,clip_on=False,zorder=4)
    for i,(c,y) in enumerate(zip(charges,debit)):
        lab=fr(y,0) if y.is_integer() else fr(y)
        ax.annotate(lab,(c,y),xytext=(0,12) if i<4 else (-16,4),
                    textcoords="offset points",color=VERT,ha="center" if i<4 else "right",weight="bold")
    sauver(fig,sortie,"01_debit")

    fig,ax=base("Taux de réussite des emprunts",
                "Chaque fraction indique le total des prêts confirmés sur les demandes des trois essais.",
                "Succès (%)")
    categories(ax,charges)
    taux=[nombre(l,"succes_global_pct") for l in s]
    ax.set_ylim(0,123)
    ax.set_yticks([0,25,50,75,100])
    ax.bar(x,taux,color=VERT,width=.58)
    for i,(b,y) in enumerate(zip(s,taux)):
        ax.text(i,y+5,fr(b["confirmees_final"],0)+" / "+fr(b["demandes"],0),ha="center",weight="bold",fontsize=10.8)
        ax.text(i,y-13 if y>=25 else y+19,fr(y,0 if y.is_integer() else 2)+" %",ha="center",
                color="white" if y>=25 else VERT,weight="bold")
    sauver(fig,sortie,"02_reussite")

    # Un trait couvre l'étendue des trois essais. Le repère central indique la médiane.
    max_lat=max(nombre(l,k) for groupe in groupes for l in groupe for k in ("latence_moy_ms","latence_p95_ms"))
    for k,titre,couleur,fichier in [
        ("latence_moy_ms","Latence moyenne par essai",BLEU,"03_latence_moyenne"),
        ("latence_p95_ms","95ᵉ centile de la latence par essai",VIOLET,"04_latence_p95")]:
        fig,ax=base(titre,"Le trait relie le minimum au maximum des trois essais. Le point indique la médiane.",
                    "Latence (ms)")
        categories(ax,charges)
        ax.set_ylim(0,math.ceil(max_lat*1.16))
        ax.yaxis.set_major_locator(MaxNLocator(nbins=5,integer=True))
        for i,(g,y) in enumerate(zip(groupes,serie(k))):
            z=[nombre(l,k) for l in g]
            lo,hi=min(z),max(z)
            ax.vlines(i,lo,hi,color=couleur,lw=2.2)
            ax.hlines([lo,hi],i-.075,i+.075,color=couleur,lw=1.6)
            ax.scatter(i,y,s=137,c=couleur,edgecolors="white",linewidths=1.3,zorder=4)
            ax.text(i,hi+ax.get_ylim()[1]*.053,fr(y),color=couleur,ha="center",weight="bold",fontsize=12.4)
        sauver(fig,sortie,fichier)

    fig,ax=base("Mémoire du processus Node.js et Hardhat",
                "Médianes des trois essais, au début de la mesure et au pic observé.", "Mémoire RSS (Mio)")
    categories(ax,charges)
    avant=serie("rss_depart_mio")
    pics=serie("rss_pic_observe_mio")
    ax.set_ylim(0,max(avant+pics)*1.25)
    ax.yaxis.set_major_locator(MaxNLocator(nbins=6))
    for dx,vals,col,titre in [(-.18,avant,LEGER,"Départ"),(.18,pics,BLEU,"Pic observé")]:
        ax.bar([i+dx for i in x],vals,width=.34,color=col,label=titre)
        for i,y in enumerate(vals):
            ax.text(i+dx,y+max(pics)*.027,fr(y,1),ha="center",fontsize=9.2,weight="bold")
    ax.legend(loc="upper left",ncol=2,frameon=False,fontsize=10.2,handlelength=1)
    sauver(fig,sortie,"05_memoire")

    fig,ax=base("Utilisation du processeur",
                "Médiane des trois essais. Une utilisation de 100 % correspond à un cœur occupé en continu.",
                "CPU (% d’un cœur)")
    categories(ax,charges)
    cpu=serie("cpu_equivalent_un_coeur_pct")
    ax.set_ylim(0,max(cpu)*1.23)
    ax.yaxis.set_major_locator(MaxNLocator(nbins=6))
    ax.bar(x,cpu,color=ORANGE,width=.54)
    for i,y in enumerate(cpu):
        ax.text(i,y+max(cpu)*.035,fr(y)+" %",ha="center",weight="bold",color=ORANGE)
    sauver(fig,sortie,"06_cpu")

    gas=serie("gas_moyen")
    ref=gas[0]
    fig,ax=base("Écart de gas moyen par emprunt",
                "Écart par rapport au premier palier ("+fr(ref,0)+" unités). Les étiquettes donnent la moyenne par prêt.",
                "Écart (unités de gas)")
    categories(ax,charges)
    diff=[val-ref for val in gas]
    m=max(1,max(abs(v) for v in diff))
    ax.set_ylim(min(0,min(diff)*1.25)-m*.04,max(0,max(diff))*1.22+m*.16)
    ax.yaxis.set_major_locator(MaxNLocator(nbins=5))
    ax.yaxis.set_major_formatter(FuncFormatter(lambda v, pos: str(round(v,2)).replace(".", ",").removesuffix(",0")))
    ax.axhline(0,color="#9EB2BD",lw=1)
    ax.vlines(x,0,diff,color=VERT,lw=3)
    ax.scatter(x,diff,s=95,c=VERT,edgecolors="white",zorder=3)
    for i,(z,g) in enumerate(zip(diff,gas)):
        ax.text(i,z+m*.09,fr(g,0 if g.is_integer() else 3),ha="center",weight="bold",color=VERT,fontsize=11.3)
    sauver(fig,sortie,"07_gas")
    print("Sept graphiques, en PNG et SVG, enregistrés dans",sortie)

def main():
    p=argparse.ArgumentParser(description="Génère les graphiques V1 depuis les deux CSV d’une campagne.")
    p.add_argument("campagne",type=Path,nargs="?",help="Dossier contenant essais.csv et synthese.csv")
    p.add_argument("--sortie",type=Path,help="Dossier de sortie facultatif")
    a=p.parse_args()
    d=a.campagne
    if d is None:
        dossiers=[j for j in sorted(Path("resultats-v1").glob("campagne-*")) if (j/"synthese.csv").exists() and (j/"essais.csv").exists()]
        if len(dossiers)!=1:
            raise ValueError("Indique le dossier voulu après le nom du script. Exemple : python3 scripts/graphiques-v1.py resultats-v1/campagne-AAAAMMJJTHHMMSSffffffZ")
        d=dossiers[0]
    if not (d/"synthese.csv").is_file() or not (d/"essais.csv").is_file():
        raise ValueError("Choisis le dossier de campagne contenant les deux fichiers CSV.")
    sortie=a.sortie or d/"graphiques-v1"
    if sortie.exists() and any(sortie.iterdir()):
        sortie=sortie.with_name(sortie.name+"-"+datetime.now().strftime("%Y%m%d-%H%M%S-%f"))
    print("Source :",d)
    generer(d,sortie)

if __name__=="__main__":
    try:
        main()
    except (OSError,ValueError,KeyError,csv.Error) as err:
        sys.exit("Analyse interrompue. "+str(err))
