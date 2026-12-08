# -*- coding: utf-8 -*-
"""Oversætter arkets udtryk (Python-syntaks) til: kontrolberegning, HTML (udskrift) og Mathcad-XML."""
import ast, math
from xml.sax.saxutils import escape
from ark import ARK

FUNK = {'min': min, 'max': max, 'sqrt': math.sqrt, 'ln': math.log, 'tan': math.tan}
KONST = {'π': math.pi}

def parse(e): return ast.parse(e.strip(), mode='eval').body

def ev(n, env):
    t = type(n)
    if t is ast.Constant: return n.value
    if t is ast.Name:
        if n.id in KONST: return KONST[n.id]
        return env[n.id]
    if t is ast.UnaryOp: return -ev(n.operand, env)
    if t is ast.BinOp:
        a, b = ev(n.left, env), ev(n.right, env)
        return {ast.Add: lambda: a + b, ast.Sub: lambda: a - b, ast.Mult: lambda: a * b, ast.Div: lambda: a / b, ast.Pow: lambda: a ** b}[type(n.op)]()
    if t is ast.Compare:
        a, b = ev(n.left, env), ev(n.comparators[0], env)
        o = type(n.ops[0])
        return float({ast.Lt: a < b, ast.LtE: a <= b, ast.Gt: a > b, ast.GtE: a >= b, ast.Eq: a == b}[o])
    if t is ast.Call:
        f = n.func.id
        if f == 'iff':
            return ev(n.args[1], env) if ev(n.args[0], env) != 0 else ev(n.args[2], env)
        return FUNK[f](*[ev(a, env) for a in n.args])
    raise ValueError(ast.dump(n))

def beregn(overstyr=None):
    """Regner hele arket; `overstyr` erstatter inddata. Returnerer {navn: værdi}."""
    env = {}
    for it in ARK:
        if it.kind == 'i':
            env[it.name] = float(overstyr[it.name]) if overstyr and it.name in overstyr else float(it.expr)
        elif it.kind == 'd':
            env[it.name] = ev(parse(it.expr), env)
    return env

# ---------------------------------------------------------------- navne og visning
GR = {'gamma': 'γ', 'psi': 'ψ', 'tau': 'τ', 'alpha': 'α', 'alfa': 'α', 'beta': 'β', 'eta': 'η'}
def gr(n): return GR.get(n, n)
def navn_html(n):
    dele = n.split('_')
    s = escape(gr(dele[0]))
    if len(dele) > 1: s += '<sub>' + escape(','.join(dele[1:])) + '</sub>'
    return s

def navn_mc(n):
    d = n.split('.') if '.' in n else n.split('_')
    return '.'.join([gr(d[0])] + d[1:])

PREC = {ast.Add: 1, ast.Sub: 1, ast.Mult: 2, ast.Div: 2, ast.Pow: 4}

def fmt(v):
    if isinstance(v, str): return v
    if abs(v - round(v)) < 1e-9 and abs(v) < 1e7: return str(int(round(v))).replace('-', '−')
    a = abs(v)
    s = f'{v:.4g}' if a >= 1e-3 and a < 1e6 else f'{v:.4g}'
    if 'e' in s:
        m, e = s.split('e'); s = f'{m}·10<sup>{int(e)}</sup>'
    return s.replace('.', ',').replace('-', '−')

def html(n, p=0):
    t = type(n)
    if t is ast.Constant:
        return (str(n.value)).replace('.', ',') if not isinstance(n.value, str) else escape(n.value)
    if t is ast.Name: return 'π' if n.id == 'π' else navn_html(n.id)
    if t is ast.UnaryOp: return '−' + html(n.operand, 3)
    if t is ast.BinOp:
        o = type(n.op); q = PREC[o]
        if o is ast.Div:
            return f'<span class="br"><span>{html(n.left)}</span><span>{html(n.right)}</span></span>'
        if o is ast.Pow:
            return f'{html(n.left, 5)}<sup>{html(n.right)}</sup>'
        sym = {ast.Add: ' + ', ast.Sub: ' − ', ast.Mult: '·'}[o]
        s = html(n.left, q) + sym + html(n.right, q + (1 if o in (ast.Sub,) else 0) + (0 if o is not ast.Mult else 0.5))
        return f'({s})' if q < p else s
    if t is ast.Compare:
        sym = {ast.Lt: ' &lt; ', ast.LtE: ' ≤ ', ast.Gt: ' &gt; ', ast.GtE: ' ≥ ', ast.Eq: ' = '}[type(n.ops[0])]
        s = html(n.left, 1) + sym + html(n.comparators[0], 1)
        return f'({s})' if p > 0 else s
    if t is ast.Call:
        f = n.func.id
        a = [html(x) for x in n.args]
        if f == 'sqrt': return f'√<span class="rod">{a[0]}</span>'
        if f == 'iff': f = 'hvis'
        return f'{f}({"; ".join(a)})'
    raise ValueError(ast.dump(n))

# ---------------------------------------------------------------- Mathcad-XML (Mathcad 15 .xmcd)
def ml(n):
    t = type(n)
    if t is ast.Constant:
        if isinstance(n.value, str): return f'<ml:str>{escape(n.value)}</ml:str>'
        v = n.value
        return f'<ml:real>{v!r}</ml:real>' if not float(v).is_integer() else f'<ml:real>{int(v)}</ml:real>'
    if t is ast.Name: return f'<ml:id xml:space="preserve">{escape(navn_mc(n.id))}</ml:id>'
    if t is ast.UnaryOp: return f'<ml:apply><ml:neg/>{ml(n.operand)}</ml:apply>'
    if t is ast.BinOp:
        op = {ast.Add: 'plus', ast.Sub: 'minus', ast.Mult: 'mult', ast.Div: 'div', ast.Pow: 'pow'}[type(n.op)]
        return f'<ml:apply><ml:{op}/>{ml(n.left)}{ml(n.right)}</ml:apply>'
    if t is ast.Compare:
        op = {ast.Lt: 'lessThan', ast.LtE: 'lessOrEqual', ast.Gt: 'greaterThan', ast.GtE: 'greaterOrEqual', ast.Eq: 'equal'}[type(n.ops[0])]
        return f'<ml:apply><ml:{op}/>{ml(n.left)}{ml(n.comparators[0])}</ml:apply>'
    if t is ast.Call:
        f = n.func.id
        if f == 'sqrt': return f'<ml:apply><ml:sqrt/>{ml(n.args[0])}</ml:apply>'
        f = 'if' if f == 'iff' else f
        return f'<ml:apply><ml:id xml:space="preserve">{f}</ml:id>' + ''.join(ml(a) for a in n.args) + '</ml:apply>'
    raise ValueError(ast.dump(n))

def xmcd(env, tekst_ark=ARK):
    NS = 'xmlns="http://schemas.mathsoft.com/worksheet30" xmlns:ws="http://schemas.mathsoft.com/worksheet30" xmlns:ml="http://schemas.mathsoft.com/math30" xmlns:u="http://schemas.mathsoft.com/units10" xmlns:p="http://schemas.mathsoft.com/provenance10"'
    reg, y, rid = [], 20, 1
    def region(left, top, w, h, indhold):
        nonlocal rid
        reg.append(f'<region region-id="{rid}" left="{left}" top="{top}" width="{w}" height="{h}" align-x="{left}" align-y="{top + h - 6}" show-border="false" show-highlight="false" is-protected="false" z-order="{rid}" background-color="inherit" tag="">{indhold}</region>')
        rid += 1
    def tekst(t, left=20, w=1000, fed=False, str_=11):
        sty = f' font-weight="bold" font-size="{str_}"' if fed else ''
        return f'<text use-page-width="false" push-down="false" lock-width="false"><p style="Normal" margin-left="0" margin-right="0" text-indent="0" text-align="left" list-style-type="none" tabs=""><f{sty}>{escape(t)}</f></p></text>'
    for it in tekst_ark:
        if it.kind == 'h':
            y += 14; region(20, y, 900, 24, tekst(it.note, fed=True, str_=14)); y += 34
        elif it.kind == 't':
            lin = max(1, math.ceil(len(it.note) / 140)); region(20, y, 1000, 18 * lin, tekst(it.note)); y += 18 * lin + 8
        else:
            if it.kind == 'i': rhs = f'<ml:real>{float(it.expr):g}</ml:real>'
            else: rhs = ml(parse(it.expr))
            nm = f'<ml:id xml:space="preserve">{escape(navn_mc(it.name))}</ml:id>'
            region(20, y, 420, 22, f'<math optimize="false" disable-calc="false"><ml:define>{nm}{rhs}</ml:define></math>')
            region(470, y, 120, 22, f'<math optimize="false" disable-calc="false"><ml:eval>{nm}</ml:eval></math>')
            region(620, y + 2, 600, 18, tekst(it.note))
            y += 28
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<worksheet {NS}>'
            '<settings><presentation><textRendering><textStyles/></textRendering></presentation><calculation><builtInVariables><TOL>0.001</TOL><ORIGIN>0</ORIGIN><PRNCOLWIDTH>8</PRNCOLWIDTH><PRNPRECISION>4</PRNPRECISION><CMRNP>0</CMRNP></builtInVariables><calculationBehavior>automatic</calculationBehavior><zeroThreshold>15</zeroThreshold><compatibilityLevel>0</compatibilityLevel></calculation><display><numericFormat><resultFormat><general><precision>4</precision></general></resultFormat></numericFormat></display></settings>'
            '<regions>' + ''.join(reg) + '</regions></worksheet>\n')
