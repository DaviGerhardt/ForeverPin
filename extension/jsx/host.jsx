// ForeverPin - by revmpt
// Lado do Premiere (ExtendScript, ES3): importa a midia e coloca na timeline.
// Respostas em texto simples: "OK|..." ou "ERR|mensagem".

var FP_BIN_NAME = "ForeverPin";

function fp_ping() {
    return "OK|" + app.version;
}

function fp_err(msg) { return "ERR|" + msg; }

function fp_norm(p) {
    return String(p).replace(/\//g, "\\").toLowerCase();
}

function fp_getBin() {
    var root = app.project.rootItem;
    for (var i = 0; i < root.children.numItems; i++) {
        var c = root.children[i];
        if (c && c.type === ProjectItemType.BIN && c.name === FP_BIN_NAME) return c;
    }
    return root.createBin(FP_BIN_NAME);
}

function fp_findInBin(bin, path) {
    var target = fp_norm(path);
    for (var i = 0; i < bin.children.numItems; i++) {
        var c = bin.children[i];
        try {
            if (c && c.type === ProjectItemType.CLIP && fp_norm(c.getMediaPath()) === target) return c;
        } catch (e) {}
    }
    return null;
}

function fp_getItem(path) {
    var bin = fp_getBin();
    var item = fp_findInBin(bin, path);
    if (item) return item;
    app.project.importFiles([path], true, bin, false);
    return fp_findInBin(bin, path);
}

// Algum clipe da trilha ocupa o intervalo [a, b)?
function fp_busy(track, a, b) {
    for (var i = 0; i < track.clips.numItems; i++) {
        var c = track.clips[i];
        var s = c.start.seconds, e = c.end.seconds;
        if (s < b - 0.0001 && e > a + 0.0001) return true;
    }
    return false;
}

function fp_addVideoTrack(seq) {
    try {
        app.enableQE();
        var qs = qe.project.getActiveSequence();
        // (qtd de video, depois da trilha, qtd de audio)
        qs.addTracks(1, seq.videoTracks.numTracks, 0);
        return true;
    } catch (e) {
        return false;
    }
}

function fp_findClipAt(track, t) {
    for (var i = 0; i < track.clips.numItems; i++) {
        var c = track.clips[i];
        if (Math.abs(c.start.seconds - t) < 0.05) return c;
    }
    return null;
}

function fp_motion(clip) {
    for (var i = 0; i < clip.components.numItems; i++) {
        var comp = clip.components[i];
        if (comp && (comp.matchName === "AE.ADBE Motion" || comp.displayName === "Motion" || comp.displayName === "Movimento")) return comp;
    }
    return null;
}

// path: arquivo local | isVideo: "1"/"0" | mode: "above" ou "fixed" | trackNum: 1..N
// dur: segundos para imagens | fit: "none" | "fit" | "fill" | w,h: tamanho original da midia
function fp_insert(path, isVideo, mode, trackNum, dur, fit, w, h) {
    try {
        var seq = app.project.activeSequence;
        if (!seq) return fp_err("Abra uma sequencia primeiro.");
        var item = fp_getItem(path);
        if (!item) return fp_err("Nao consegui importar o arquivo.");

        var length;
        if (isVideo !== "1") {
            dur = Number(dur) || 5;
            try { item.setInPoint(0, 4); } catch (e0) {}
            try { item.setOutPoint(dur, 4); } catch (e1) {}
            length = dur;
        } else {
            try { length = item.getOutPoint().seconds - item.getInPoint().seconds; } catch (e2) { length = 5; }
            if (!(length > 0)) length = 5;
        }

        var t = seq.getPlayerPosition().seconds;
        var tracks = seq.videoTracks;
        var idx;

        if (mode === "fixed") {
            idx = (Number(trackNum) || 1) - 1;
            while (idx >= tracks.numTracks) {
                if (!fp_addVideoTrack(seq)) return fp_err("A trilha V" + (idx + 1) + " nao existe.");
                tracks = seq.videoTracks;
            }
        } else {
            // "acima do video": primeira trilha livre acima do que esta na agulha
            var top = -1;
            for (var i = 0; i < tracks.numTracks; i++) {
                if (fp_busy(tracks[i], t, t + 0.001)) top = i;
            }
            idx = top + 1;
            while (idx < tracks.numTracks && fp_busy(tracks[idx], t, t + length)) idx++;
            if (idx >= tracks.numTracks) {
                if (!fp_addVideoTrack(seq)) return fp_err("Nao ha trilha livre acima. Crie uma trilha de video.");
                tracks = seq.videoTracks;
                if (idx >= tracks.numTracks) return fp_err("Nao ha trilha livre acima. Crie uma trilha de video.");
            }
        }

        var track = tracks[idx];
        track.overwriteClip(item, t);

        var clip = fp_findClipAt(track, t);
        if (clip && fit !== "none") {
            w = Number(w); h = Number(h);
            var fw = seq.frameSizeHorizontal, fh = seq.frameSizeVertical;
            if (w > 0 && h > 0 && fw > 0 && fh > 0) {
                var sx = fw / w, sy = fh / h;
                var s = (fit === "fill" ? Math.max(sx, sy) : Math.min(sx, sy)) * 100;
                var m = fp_motion(clip);
                if (m && m.properties.numItems > 1) {
                    try { m.properties[1].setValue(s, true); } catch (e3) {}
                }
            }
        }
        return "OK|V" + (idx + 1);
    } catch (e) {
        return fp_err(String(e));
    }
}

// ---------- limpeza do que foi desfeito (Ctrl+Z) ou apagado da timeline ----------

function fp_projectPath() {
    try { return "OK|" + app.project.path; } catch (e) { return fp_err(String(e)); }
}

function fp_findProject(projPath) {
    var target = fp_norm(projPath);
    for (var i = 0; i < app.projects.numProjects; i++) {
        var p = app.projects[i];
        try { if (fp_norm(p.path) === target) return p; } catch (e) {}
    }
    return null;
}

// Marca em "set" todos os arquivos usados em alguma sequencia do projeto.
function fp_collectUsed(proj, set) {
    for (var s = 0; s < proj.sequences.numSequences; s++) {
        var seq = proj.sequences[s];
        var groups = [seq.videoTracks, seq.audioTracks];
        for (var g = 0; g < groups.length; g++) {
            for (var t = 0; t < groups[g].numTracks; t++) {
                var tr = groups[g][t];
                for (var c = 0; c < tr.clips.numItems; c++) {
                    try {
                        var pi = tr.clips[c].projectItem;
                        if (pi) set[fp_norm(pi.getMediaPath())] = true;
                    } catch (e) {}
                }
            }
        }
    }
}

var FP_TRASH_NAME = "_foreverpin_remover";

// Pasta ForeverPin na raiz de um projeto (cria se "create").
function fp_binOf(proj, create) {
    var root = proj.rootItem, i;
    for (i = 0; i < root.children.numItems; i++) {
        var c = root.children[i];
        if (c && c.type === ProjectItemType.BIN && c.name === FP_BIN_NAME) return c;
    }
    if (!create) return null;
    var b = root.createBin(FP_BIN_NAME);
    if (b && b.type === ProjectItemType.BIN) return b;
    for (i = 0; i < root.children.numItems; i++) {
        if (root.children[i].name === FP_BIN_NAME && root.children[i].type === ProjectItemType.BIN) return root.children[i];
    }
    return null;
}

// Junta todos os itens de midia do projeto (em qualquer pasta) cujo arquivo esta em "want".
// Cada achado: { item, inFP } (inFP = esta dentro da pasta ForeverPin).
function fp_walk(bin, want, out, inFP, inner) {
    for (var i = 0; i < bin.children.numItems; i++) {
        var c = bin.children[i];
        if (!c) continue;
        try {
            if (c.type === ProjectItemType.BIN) {
                if (c.name === FP_TRASH_NAME) continue;
                fp_walk(c, want, out, inFP || (!inner && c.name === FP_BIN_NAME), true);
            } else {
                var mp = fp_norm(c.getMediaPath());
                if (want[mp]) out.push({ item: c, path: mp, inFP: inFP });
            }
        } catch (e) {}
    }
}

function fp_set(list) {
    var s = {};
    for (var i = 0; i < list.length; i++) s[fp_norm(list[i])] = true;
    return s;
}

// Tira do projeto (de qualquer pasta) os itens desses arquivos.
// Devolve um texto curto dizendo o que aconteceu (vai para o registro).
function fp_removeItems(proj, list) {
    var found = [], i;
    fp_walk(proj.rootItem, fp_set(list), found, false);
    if (!found.length) return "nada para tirar do projeto";
    var root = proj.rootItem, trash = root.createBin(FP_TRASH_NAME);
    if (!trash || trash.type !== ProjectItemType.BIN) {
        trash = null;
        for (i = 0; i < root.children.numItems; i++) {
            if (root.children[i].name === FP_TRASH_NAME) { trash = root.children[i]; break; }
        }
    }
    if (!trash) return "nao consegui criar a pasta temporaria";
    var moved = 0, err = "";
    for (i = 0; i < found.length; i++) { try { found[i].item.moveBin(trash); moved++; } catch (e) { err = String(e); } }
    var del = "ok";
    try { trash.deleteBin(); } catch (e2) { del = String(e2); }
    // a pasta ForeverPin ficou vazia? sai do projeto tambem
    var gone = "";
    try {
        var fpBin = fp_binOf(proj, false);
        if (fpBin && moved && fpBin.children.numItems === 0) { fpBin.deleteBin(); gone = ", pasta ForeverPin vazia apagada"; }
    } catch (e3) {}
    return "tirados " + moved + "/" + found.length + (err ? " (" + err + ")" : "") + ", apagar pasta: " + del + gone;
}

// Algum projeto aberto (fora "except") ainda tem esse arquivo?
function fp_inOtherProject(except, file) {
    var want = {}; want[file] = true;
    for (var i = 0; i < app.projects.numProjects; i++) {
        var p = app.projects[i];
        try {
            if (fp_norm(p.path) === fp_norm(except.path)) continue;
            var out = [];
            fp_walk(p.rootItem, want, out, false);
            if (out.length) return true;
        } catch (e) {}
    }
    return false;
}

// projPath: projeto onde a midia foi usada | filesStr: arquivos separados por "\n"
// Resposta: uma letra por arquivo:
//   U esta numa sequencia | N saiu do projeto (o arquivo pode ir para o cache)
//   K nao esta na timeline, mas continua em algum projeto (o arquivo fica) | ? projeto fechado
function fp_check(projPath, filesStr) {
    try {
        var files = String(filesStr).split("\n"), out = [], i;
        var proj = fp_findProject(projPath);
        if (!proj) { for (i = 0; i < files.length; i++) out.push("?"); return "OK|" + out.join("") + "|projeto fechado (" + app.projects.numProjects + " abertos)"; }
        var used = {};
        fp_collectUsed(proj, used);
        var unused = [];
        for (i = 0; i < files.length; i++) {
            var f = fp_norm(files[i]);
            if (used[f]) out.push("U"); else { out.push("N"); unused.push(f); }
        }
        if (!unused.length) return "OK|" + out.join("") + "|";
        var info = fp_removeItems(proj, unused);
        // confere de novo: so libera o arquivo se ele saiu mesmo do projeto
        var left = [];
        fp_walk(proj.rootItem, fp_set(unused), left, false);
        var still = {};
        for (i = 0; i < left.length; i++) still[left[i].path] = true;
        for (i = 0; i < files.length; i++) {
            if (out[i] !== "N") continue;
            var g = fp_norm(files[i]);
            if (still[g] || fp_inOtherProject(proj, g)) out[i] = "K";
        }
        return "OK|" + out.join("") + "|" + info;
    } catch (e) {
        return fp_err(String(e));
    }
}

// Depois de arrastar: o Premiere importa a midia solta no projeto.
// Coloca dentro da pasta ForeverPin. Resposta: "OK|<movidos>" ou "OK|0" se ainda nao achou.
function fp_organize(filesStr) {
    try {
        var proj = app.project;
        if (!proj) return "OK|0";
        var found = [], i, n = 0;
        fp_walk(proj.rootItem, fp_set(String(filesStr).split("\n")), found, false);
        var loose = [];
        for (i = 0; i < found.length; i++) if (!found[i].inFP) loose.push(found[i].item);
        if (!found.length) return "OK|0";
        if (!loose.length) return "OK|ja";
        var bin = fp_binOf(proj, true);
        if (!bin) return fp_err("sem pasta ForeverPin");
        for (i = 0; i < loose.length; i++) { try { loose[i].moveBin(bin); n++; } catch (e) {} }
        return "OK|" + n;
    } catch (e) {
        return fp_err(String(e));
    }
}

// ---------- aviso instantaneo: a sequencia mudou (inserir, apagar, Ctrl+Z) ----------
var FP_EVENT = "com.revmpt.foreverpin.structure";
var fp_xlib = null; // precisa ficar guardado para o CSXSEvent funcionar

function fp_onStructure() {
    try {
        var ev = new CSXSEvent();
        ev.type = FP_EVENT;
        ev.data = "";
        ev.dispatch();
    } catch (e) {}
}

function fp_bindEvents() {
    try {
        try { if (!fp_xlib) fp_xlib = new ExternalObject("lib:PlugPlugExternalObject"); } catch (e0) {}
        app.bind("onActiveSequenceStructureChanged", fp_onStructure);
        return "OK|1";
    } catch (e) {
        return fp_err(String(e));
    }
}
