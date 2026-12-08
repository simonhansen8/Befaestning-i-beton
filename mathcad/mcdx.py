# -*- coding: utf-8 -*-
"""Skriver arket som Mathcad Prime-fil (.mcdx), opbygget efter en .mcdx gemt fra Prime (skabelon/ = Primes egne standarddele).

Struktur: zip med mathcad/worksheet.xml (regioner), mathcad/result.xml (alle resultater 'Pending' – Prime regner ved åbning),
mathcad/xaml/FlowDocumentN.XamlPackage (tekstregioner) og de uændrede standarddele i skabelon/.
"""
import ast, io, math, pathlib, re, uuid, zipfile
from xml.sax.saxutils import escape
import motor
from ark import ARK

SK = pathlib.Path(__file__).parent / 'skabelon'
NS_WS = ('xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:ve="http://schemas.openxmlformats.org/markup-compatibility/2006" '
         'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:ws="http://schemas.mathsoft.com/worksheet50" '
         'xmlns:ml="http://schemas.mathsoft.com/math50" xmlns:u="http://schemas.mathsoft.com/units10" xmlns:p="http://schemas.mathsoft.com/provenance10" '
         'xmlns="http://schemas.mathsoft.com/worksheet50"')
SPAN = 'xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:pw="clr-namespace:Ptc.Wpf;assembly=Ptc.Core"'
FLOW = ('<FlowDocument FontFamily="Tahoma" FontStyle="Normal" FontWeight="Normal" FontSize="14.6666666666667" Foreground="#FF000000" '
        'Background="#00FFFFFF" TextAlignment="Left" xml:lang="da-dk" Typography.Variants="Normal" xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" />')

def ident(n):
    d = motor.navn_mc(n).split('.')
    if len(d) == 1: return f'<ml:id labels="VARIABLE" xml:space="preserve">{escape(d[0])}</ml:id>'
    return f'<ml:id labels="VARIABLE" xml:space="preserve"><Span {SPAN}>{escape(d[0])}<pw:Subscript>{escape(",".join(d[1:]))}</pw:Subscript></Span></ml:id>'

PLUSMINUS = (ast.Add, ast.Sub)
def er_sum(n): return isinstance(n, ast.BinOp) and isinstance(n.op, PLUSMINUS)
def er_prod(n): return isinstance(n, ast.BinOp) and isinstance(n.op, (ast.Mult, ast.Div))
def par(n, behov):
    x = mx(n)
    return f'<ml:parens>{x}</ml:parens>' if behov else x

def mx(n):
    t = type(n)
    if t is ast.Constant:
        if isinstance(n.value, str): return f'<ml:str xml:space="preserve">{escape(n.value)}</ml:str>'
        v = float(n.value)
        return f'<ml:real>{int(v) if v.is_integer() else repr(v)}</ml:real>'
    if t is ast.Name: return ident(n.id)
    if t is ast.BinOp:
        o = type(n.op)
        if o is ast.Add or o is ast.Sub:
            return f'<ml:apply><ml:{"plus" if o is ast.Add else "minus"} />{mx(n.left)}{par(n.right, er_sum(n.right) and o is ast.Sub)}</ml:apply>'
        if o is ast.Mult:
            return f'<ml:apply><ml:mult />{par(n.left, er_sum(n.left))}{par(n.right, er_sum(n.right))}</ml:apply>'
        if o is ast.Div:
            return f'<ml:apply><ml:div />{par(n.left, False)}{par(n.right, er_sum(n.right))}</ml:apply>'
        if o is ast.Pow:
            return f'<ml:apply><ml:pow />{par(n.left, er_sum(n.left) or er_prod(n.left) or isinstance(n.left, ast.BinOp))}{par(n.right, isinstance(n.right, ast.BinOp))}</ml:apply>'
    if t is ast.Compare:
        op = {ast.Lt: 'lessThan', ast.LtE: 'lessOrEqual', ast.Gt: 'greaterThan', ast.GtE: 'greaterOrEqual', ast.Eq: 'equal'}[type(n.ops[0])]
        return f'<ml:apply><ml:{op} />{par(n.left, er_sum(n.left))}{par(n.comparators[0], er_sum(n.comparators[0]))}</ml:apply>'
    if t is ast.Call:
        f = n.func.id
        if f == 'sqrt': return f'<ml:apply><ml:nthRoot /><ml:placeholder />{mx(n.args[0])}</ml:apply>'
        if f == 'iff': raise ValueError('iff må kun stå øverst i en definition')
        a = ''.join(mx(x) for x in n.args)
        if len(n.args) > 1: a = f'<ml:sequence>{a}</ml:sequence>'
        return f'<ml:apply><ml:id labels="FUNCTION" xml:space="preserve">{f}</ml:id>{a}</ml:apply>'
    raise ValueError(ast.dump(n))

def test(c):
    if isinstance(c, ast.Compare): return mx(c)
    return f'<ml:apply><ml:greaterThan />{mx(c)}<ml:real>0.5</ml:real></ml:apply>'

def program(n): return f'<ml:program>{mx(n)}</ml:program>'

def if_blok(n):
    """iff(c, a, iff(c2, b, d)) -> ml:if / ml:elseif / ml:else (som i Primes egne filer)."""
    ud = f'<ml:if><ml:test>{test(n.args[0])}</ml:test><ml:then>{program(n.args[1])}</ml:then>'
    r = n.args[2]
    while isinstance(r, ast.Call) and r.func.id == 'iff':
        ud += f'<ml:elseif><ml:test>{test(r.args[0])}</ml:test><ml:then>{program(r.args[1])}</ml:then></ml:elseif>'
        r = r.args[2]
    return ud + f'<ml:else>{program(r)}</ml:else></ml:if>'

def hoejde(n, if_):
    if if_: return 28 * (1 + sum(1 for _ in ast.walk(n) if isinstance(_, ast.Call) and _.func.id == 'iff'))
    h = 28
    if any(isinstance(x, ast.BinOp) and isinstance(x.op, ast.Div) for x in ast.walk(n)): h = 52
    return h

def tekst_xaml(runs, stoerrelse=None, fed=False, kursiv=False):
    """runs: [(tekst, sænket)] -> Document.xaml"""
    attr = (f' FontWeight="Bold"' if fed else '') + (f' FontSize="{stoerrelse}"' if stoerrelse else '') + (' FontStyle="Italic"' if kursiv else '')
    r = ''.join(f'<Run style="Normal" xml:lang="da-dk"{attr}{" Typography.Variants=\"Subscript\"" if sub else ""}>{escape(t)}</Run>' for t, sub in runs)
    return ('<Section xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xml:space="preserve" TextAlignment="Left" LineHeight="Auto" '
            'IsHyphenationEnabled="False" xml:lang="da-dk" FlowDirection="LeftToRight" FontFamily="Tahoma" FontStyle="Normal" FontWeight="Normal" '
            'FontStretch="Normal" FontSize="14.6666666666667" Foreground="#FF000000" Typography.Variants="Normal">'
            f'<Paragraph>{r}</Paragraph></Section>')

def runs(t):
    ud, pos = [], 0
    for m in re.finditer(r'(?<![A-Za-z])([A-Za-zγψτσαβη⁰]{1,2})_([A-Za-z0-9,]+)', t):
        if m.start() > pos: ud.append((t[pos:m.start()], False))
        ud.append((m.group(1), False)); ud.append((m.group(2), True)); pos = m.end()
    ud.append((t[pos:], False))
    return [x for x in ud if x[0]]

def xamlpakke(xaml):
    b = io.BytesIO()
    with zipfile.ZipFile(b, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="utf-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xaml" ContentType="application/vnd.ms-wpf.xaml+xml" /><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" /></Types>')
        z.writestr('_rels/.rels', f'<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Type="http://schemas.microsoft.com/wpf/2005/10/xaml/entry" Target="/Xaml/Document.xaml" Id="R{uuid.uuid4().hex[:16]}" /></Relationships>')
        z.writestr('Xaml/Document.xaml', xaml)
    return b.getvalue()

def byg(sti, ark=ARK):
    regioner, pakker, rels, resultater = [], [], [], []
    y, rid, resid, tid = 0.0, 0, 0, 0
    VL, VM = 0.0, 300.0   # tekst/etiket til venstre (bredde 290), matematik i højre kolonne
    def tekst_region(runs_, left, top, bredde, hoej, **kw):
        nonlocal rid, tid
        idref = 'R' + uuid.uuid4().hex[:16]
        pakker.append((f'mathcad/xaml/FlowDocument{tid}.XamlPackage', xamlpakke(tekst_xaml(runs_, **kw))))
        rels.append(f'<Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/flowDocument" Target="/mathcad/xaml/FlowDocument{tid}.XamlPackage" Id="{idref}" />')
        regioner.append(f'<region region-id="{rid}" width="{bredde}" actualWidth="{bredde}" actualHeight="{hoej}" top="{top}" left="{left}"><text item-idref="{idref}">{FLOW}</text></region>')
        rid += 1; tid += 1
    def math_region(indhold, left, top, hoej):
        nonlocal rid, resid
        regioner.append(f'<region region-id="{rid}" actualWidth="150" actualHeight="{hoej}" top="{top}" left="{left}"><math resultRef="{resid}">{indhold}</math></region>')
        resultater.append(f'<resultData result-id="{resid}" calculation-status="Pending"><ml:result /></resultData>')
        rid += 1; resid += 1
    for it in ark:
        if it.kind == 'h':
            y += 18; tekst_region(runs(it.note), 0, y, 680.0, 26, stoerrelse=20 if it.note.startswith('Anker i beton') else 17, fed=True); y += 40
        elif it.kind == 't':
            linjer = max(1, math.ceil(len(it.note) / 95))
            tekst_region(runs(it.note), 0, y, 680.0, 18 * linjer, kursiv=len(it.note) > 100); y += 20 * linjer + 8
        else:
            kommentar = it.note + ('' if it.kind == 'i' else '')
            n = None if it.kind == 'i' else motor.parse(it.expr)
            if it.kind == 'i':
                v = float(it.expr); rhs = f'<ml:real>{int(v) if v.is_integer() else repr(v)}</ml:real>'
                h = 28; ind = f'<ml:define>{ident(it.name)}{rhs}</ml:define>'; eval_ = False
            elif isinstance(n, ast.Call) and n.func.id == 'iff':
                h = hoejde(n, True); ind = f'<ml:define>{ident(it.name)}{if_blok(n)}</ml:define>'; eval_ = True
            elif isinstance(n, ast.Constant):
                h = 28; ind = f'<ml:define>{ident(it.name)}{mx(n)}</ml:define>'; eval_ = False
            else:
                h = hoejde(n, False)
                ind = f'<ml:define>{ident(it.name)}<ml:eval>{mx(n)}<ml:unitOverride><ml:placeholder /></ml:unitOverride></ml:eval></ml:define>'; eval_ = False
            kl = max(1, math.ceil(len(kommentar) / 34))
            rad = max(h, 16 * kl + 6)
            tekst_region(runs(kommentar), VL, y + 2, 290.0, 16 * kl, stoerrelse=None)
            math_region(ind, VM, y, h)
            if eval_:
                math_region(f'<ml:eval>{ident(it.name)}<ml:unitOverride><ml:placeholder /></ml:unitOverride></ml:eval>', VM, y + h + 4, 24); rad = max(rad, h + 32)
            y += rad + 10
    ws = f'<worksheet msg-id="NoMessage" {NS_WS}><regions>' + ''.join(regioner) + '</regions></worksheet>'
    res = ('<?xml version="1.0" encoding="utf-8"?><resultsList xmlns:ml="http://schemas.mathsoft.com/math50" xmlns:u="http://schemas.mathsoft.com/units10" '
           'xmlns="http://schemas.mathsoft.com/result10">' + ''.join(resultater) + '</resultsList>')
    rl = ('﻿<?xml version="1.0" encoding="utf-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + ''.join(rels) + '</Relationships>')
    with zipfile.ZipFile(sti, 'w', zipfile.ZIP_DEFLATED) as z:
        z.write(SK / '[Content_Types].xml', '[Content_Types].xml')
        z.write(SK / '_rels/.rels', '_rels/.rels')
        z.writestr('mathcad/worksheet.xml', ws)
        z.writestr('mathcad/_rels/worksheet.xml.rels', rl)
        for nm, b in pakker: z.writestr(nm, b)
        for f in ['mathcad/header.xml', 'mathcad/footer.xml', 'docProps/core.xml', 'docProps/app.xml', 'mathcad/settings/presentation.xml', 'mathcad/settings/calculation.xml', 'mathcad/integration.xml']:
            z.write(SK / f, f)
        z.writestr('mathcad/result.xml', res)
    return rid, resid
