import { useMemo, useState } from 'react'
import {
  Activity, AlignLeft, ArrowLeftRight, Atom, BarChart3, BookOpen, CheckCircle2,
  ChevronRight, CircleHelp, ClipboardList, Code2, Dna, Download, FlaskConical,
  GitCompareArrows, Microscope, Search, ShieldCheck, Sparkles, Terminal, Waves,

} from 'lucide-react'
import { apiPost } from './services/api'
import Metric from './components/Metric'
import SequenceInput from './components/SequenceInput'
import CompositionChart from './components/CompositionChart'
import AdvancedWorkflows from './components/AdvancedWorkflows'

const sampleDNA = 'ATGGCCATTGTAATGGGCCGCTGAAAGGGTGCCCGATAG'
const sampleProtein = 'MKWVTFISLLFLFSSAYS'

function saveFile(name, content, type = 'application/json') {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  URL.revokeObjectURL(url)
}

function downloadCSV(result) {
  const rows = [['Metric', 'Value']]
  Object.entries(result).forEach(([key, value]) => {
    if (Array.isArray(value) || (value && typeof value === 'object')) return
    rows.push([key, String(value ?? '')])
  })
  const csv = rows.map(row => row.map(value => `"${String(value).replaceAll('"', '""')}"`).join(',')).join('\n')
  saveFile('biosequence-analysis.csv', csv, 'text/csv;charset=utf-8')
}

function AlignmentWalkthrough({ alignment }) {
  const a = alignment.aligned_sequence_a || ''
  const b = alignment.aligned_sequence_b || ''
  let matches = 0
  let mismatches = 0
  let gapColumns = 0
  let gapRuns = 0
  let gapRunLength = 0
  let gapScoreTotal = 0
  let pairScoreTotal = 0
  let previousWasGap = false

  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    const isGap = a[i] === '-' || b[i] === '-'
    if (isGap) {
      gapColumns += 1
      if (!previousWasGap) {
        gapRuns += 1
        gapScoreTotal += Number(alignment.gap_score)
        gapRunLength = 1
      } else {
        gapScoreTotal += Number(alignment.gap_score)
        gapRunLength += 1
      }
    } else if (a[i] === b[i]) {
      matches += 1
      pairScoreTotal += Number(alignment.match_score)
    } else {
      mismatches += 1
      pairScoreTotal += Number(alignment.mismatch_score)
    }
    previousWasGap = isGap
  }
  const calculatedScore = pairScoreTotal + gapScoreTotal
  const scoreMatches = Math.abs(calculatedScore - Number(alignment.score)) < 0.0001
  const columns = Math.min(a.length, b.length)
  const steps = [
    { title: 'Prepare the input sequences', body: `The tool cleans whitespace and FASTA formatting, then compares ${a.replaceAll('-', '').length} residues in Sequence A with ${b.replaceAll('-', '').length} residues in Sequence B.` },
    { title: 'Choose the alignment strategy', body: alignment.mode === 'global' ? 'Global alignment aims to align both sequences from beginning to end. It is suitable when the sequences are expected to be related across their full lengths.' : 'Local alignment searches for the highest-scoring matching region or regions. Unrelated ends can be left outside the reported alignment.' },
    { title: 'Set the scoring rules', body: `Identical characters: +${alignment.match_score}; different characters: ${alignment.mismatch_score}; each gap position: ${alignment.gap_score}. The algorithm uses these values to prefer biologically meaningful alignments.` },
    { title: 'Build and trace the optimal alignment', body: `The pairwise aligner uses dynamic programming to evaluate possible residue pairings and gaps, then returns a highest-scoring alignment. The selected implementation reports: ${alignment.algorithm}.` },
    { title: 'Read the aligned positions', body: `The result contains ${columns} alignment columns: ${matches} matches, ${mismatches} mismatches and ${gapColumns} gap columns across ${gapRuns} gap run(s). A vertical bar (|) marks a match, a dot (.) marks a mismatch, and a blank position indicates a gap.` },
    { title: 'Understand the final score', body: scoreMatches ? `For this alignment, the displayed score is consistent with the configured scoring scheme: ${pairScoreTotal} from matches/mismatches plus ${gapScoreTotal} from gap positions = ${calculatedScore}.` : `The aligner reports a score of ${alignment.score}. The simple column summary is ${calculatedScore}; gap-open/extension handling or terminal-gap rules can make a hand calculation differ, so use the aligner's score as authoritative.` },
  ]

  return <section className="panel alignment-walkthrough">
    <div className="panel-heading"><div><span className="eyebrow">LEARN THE RESULT</span><h2>Step-by-step alignment explanation</h2><p className="muted">How the sequences were compared and how to interpret the result.</p></div><span className="icon-chip"><BookOpen size={18} /></span></div>
    <div className="alignment-summary-grid">
      <div><strong>{matches}</strong><span>Matches</span></div><div><strong>{mismatches}</strong><span>Mismatches</span></div><div><strong>{gapColumns}</strong><span>Gap columns</span></div><div><strong>{columns}</strong><span>Alignment columns</span></div>
    </div>
    <div className="table-wrap alignment-explanation-table">
      <table>
        <thead><tr><th>Step</th><th>Process</th><th>Explanation based on this result</th></tr></thead>
        <tbody>{steps.map((step, index) => <tr key={step.title}><td>{index + 1}</td><td><strong>{step.title}</strong></td><td>{step.body}</td></tr>)}</tbody>
      </table>
    </div>
    <div className="walkthrough-note"><strong>Important:</strong> Global and local alignment are comparison methods, not a biological diagnosis. A high score suggests stronger similarity under the selected scoring settings; it does not by itself prove function or evolutionary relationship.</div>
  </section>
}

function App() {
  const [sequence, setSequence] = useState(sampleDNA)
  const [sequenceType, setSequenceType] = useState('dna')
  const [activeTab, setActiveTab] = useState('overview')
  const [analysis, setAnalysis] = useState(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [transformResult, setTransformResult] = useState('')
  const [translation, setTranslation] = useState(null)
  const [orfResult, setOrfResult] = useState(null)
  const [motif, setMotif] = useState('ATG')
  const [motifResult, setMotifResult] = useState(null)
  const [proteinSequence, setProteinSequence] = useState(sampleProtein)
  const [proteinResult, setProteinResult] = useState(null)
  const [seqA, setSeqA] = useState('GATTACA')
  const [seqB, setSeqB] = useState('GCATGCU')
  const [alignMode, setAlignMode] = useState('global')
  const [match, setMatch] = useState(2)
  const [mismatch, setMismatch] = useState(-1)
  const [gap, setGap] = useState(-2)
  const [alignment, setAlignment] = useState(null)
  const [kmerSize, setKmerSize] = useState(3)
  const [kmerResult, setKmerResult] = useState(null)
  const [codonResult, setCodonResult] = useState(null)
  const [phyloMode, setPhyloMode] = useState('upgma')
  const [msaSequences, setMsaSequences] = useState('>Seq_A\nATGCTAGC\n>Seq_B\nATG-TAGC\n>Seq_C\nATGCTTGC')
  const [readSequence, setReadSequence] = useState('ATGCTAGCTAGGCTAACCGT')
  const [account, setAccount] = useState(() => localStorage.getItem('bsi_demo_user') || '')
  const [authView, setAuthView] = useState(new URLSearchParams(window.location.search).has('token') ? 'reset' : 'login')
  const [authName, setAuthName] = useState('')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authMessage, setAuthMessage] = useState('')

  const residueCount = useMemo(() => sequence.replace(/^>.*$/gm, '').replace(/\s/g, '').length, [sequence])

  async function runAction(action, callback) {
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await action()
      callback(result)
      setNotice('Analysis completed successfully.')
    } catch (err) {
      setError(err.message || 'Something went wrong.')
    } finally {
      setBusy(false)
    }
  }

  async function runAnalyze() {
    setLoading(true)
    setError('')
    setNotice('')
    try {
      const result = await apiPost('analyze', { sequence, sequence_type: sequenceType })
      setAnalysis(result)
      setNotice('Sequence analyzed successfully.')
      setActiveTab('overview')
    } catch (err) {
      setError(err.message || 'Could not analyze sequence.')
    } finally {
      setLoading(false)
    }
  }

  async function runTransform(operation) {
    await runAction(() => apiPost('transform', { sequence, operation }), result => {
      setTransformResult(result.result)
    })
  }

  async function runTranslate() {
    await runAction(() => apiPost('translate', { sequence, frame: 0, to_stop: false }), setTranslation)
  }

  async function runORFs() {
    await runAction(() => apiPost('orfs', { sequence, min_aa: 1 }), setOrfResult)
  }

  async function runMotif() {
    await runAction(() => apiPost('motifs', { sequence, motif }), setMotifResult)
  }

  async function runProtein() {
    await runAction(() => apiPost('protein', { sequence: proteinSequence }), setProteinResult)
  }

  async function runKmerAnalysis() {
    await runAction(() => apiPost('kmers', {
      sequence, sequence_type: sequenceType, k: Number(kmerSize),
    }), setKmerResult)
  }

  async function runCodonAnalysis() {
    await runAction(() => apiPost('codon-usage', { sequence }), setCodonResult)
  }

  async function runAlignment() {
    await runAction(() => apiPost('align', {
      sequence_a: seqA, sequence_b: seqB, mode: alignMode,
      match: Number(match), mismatch: Number(mismatch), gap: Number(gap),
    }), setAlignment)
  }

  const navItems = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'sequence', label: 'Sequence tools', icon: Dna },
    { id: 'alignment', label: 'Pairwise alignment', icon: GitCompareArrows },
    { id: 'protein', label: 'Protein explorer', icon: Atom },
    { id: 'advanced', label: 'Advanced analytics', icon: BarChart3 },
    { id: 'msa', label: 'Multiple alignment', icon: AlignLeft },
    { id: 'phylo', label: 'Phylogenetics', icon: GitCompareArrows },
    { id: 'sequencing', label: 'Sequencing & assembly', icon: FlaskConical },
    { id: 'omics', label: 'Genomics & omics', icon: Activity },
    { id: 'integrations', label: 'Advanced integrations', icon: Terminal },
    { id: 'guide', label: 'Method guide', icon: BookOpen },
  ]

  async function handleAuth(event) {
    event.preventDefault()
    const email = authEmail.trim().toLowerCase()
    setAuthMessage('')
    try {
      if (authView === 'forgot') {
        const result = await apiPost('auth/forgot', { email })
        setAuthMessage(result.message)
        return
      }
      if (authView === 'reset') {
        const token = new URLSearchParams(window.location.search).get('token')
        const result = await apiPost('auth/reset', { token, password: authPassword })
        setAuthMessage(result.message)
        setAuthView('login')
        window.history.replaceState({}, '', window.location.pathname)
        return
      }
      if (authView === 'register') {
        const result = await apiPost('auth/register', { name: authName, email, password: authPassword })
        setAuthMessage(`Account created for ${result.user.name}. You can now sign in.`)
        setAuthView('login')
        setAuthPassword('')
        return
      }
      const result = await apiPost('auth/login', { email, password: authPassword })
      localStorage.setItem('bsi_demo_user', result.user.email)
      setAccount(result.user.email)
      setAuthMessage('')
    } catch (err) { setAuthMessage(err.message || 'Authentication failed.') }
  }

  if (!account) return (
    <div className="auth-screen">
      <div className="auth-art"><div className="auth-brand"><Dna size={25}/> BioSequence <span>INSIGHT LAB</span></div><div className="auth-copy"><span className="eyebrow">COMPUTATIONAL BIOLOGY WORKSPACE</span><h1>Explore the language<br/>of <em>life itself.</em></h1><p>Sequence analysis, alignment, phylogenetics and molecular discovery in one learning workspace.</p><div className="auth-feature-list"><span>✓ Sequence analytics</span><span>✓ Alignment & phylogeny</span><span>✓ Reproducible learning tools</span></div></div><div className="auth-orbit">A · T<br/>G · C</div></div>
      <div className="auth-panel"><form className="auth-card" onSubmit={handleAuth}><span className="eyebrow">{authView === 'forgot' || authView === 'reset' ? 'ACCOUNT RECOVERY' : authView === 'register' ? 'CREATE ACCOUNT' : 'WELCOME BACK'}</span><h2>{authView === 'forgot' ? 'Reset your password' : authView === 'reset' ? 'Choose a new password' : authView === 'register' ? 'Register your account' : 'Sign in to your lab'}</h2><p className="muted">{authView === 'forgot' ? 'Enter your account email to receive a reset link.' : authView === 'reset' ? 'Choose a new password for your account.' : authView === 'register' ? 'Create your personal research workspace.' : 'Access your bioinformatics workspace.'}</p>{authView === 'register' && <><label>Full name</label><input value={authName} onChange={e=>setAuthName(e.target.value)} placeholder="Your full name" required minLength={2}/></>}{authView !== 'reset' && <><label>Email address</label><input type="email" value={authEmail} onChange={e=>setAuthEmail(e.target.value)} placeholder="name@example.com" required/></>}{authView !== 'forgot' && <><label>{authView === 'reset' ? 'New password' : 'Password'}</label><input type="password" value={authPassword} onChange={e=>setAuthPassword(e.target.value)} placeholder="At least 10 characters" required minLength={10}/></>}{authMessage && <div className="auth-message">{authMessage}</div>}<button className="button button-primary full-button" type="submit">{authView === 'forgot' ? 'Email reset link' : authView === 'reset' ? 'Update password' : authView === 'register' ? 'Create account' : 'Sign in'}</button>{authView === 'login' && <><button type="button" className="text-button auth-link" onClick={()=>{setAuthView('forgot');setAuthMessage('')}}>Forgot password?</button><button type="button" className="text-button auth-link" onClick={()=>{setAuthView('register');setAuthMessage('')}}>New here? Create an account</button></>}{authView !== 'login' && <button type="button" className="text-button auth-link" onClick={()=>{setAuthView('login');setAuthMessage('')}}>Back to sign in</button>}<p className="auth-disclaimer">Accounts are stored by the Flask backend. Password reset emails require Gmail SMTP configuration using an app password; never place credentials in frontend code.</p></form></div>
    </div>
  )

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark"><Dna size={23} /></div>
          <div><strong>BioSequence</strong><span>INSIGHT LAB</span></div>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav aria-label="Main navigation">
          {navItems.map(item => {
            const Icon = item.icon
            return (
              <button key={item.id} className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
                onClick={() => { setActiveTab(item.id); setError(''); setNotice('') }}>
                <Icon size={17} /><span>{item.label}</span>{activeTab === item.id && <ChevronRight size={15} className="nav-chevron" />}
              </button>
            )
          })}
        </nav>
        <div className="sidebar-bottom">
          <div className="sidebar-status"><span className="status-dot" /><span>Local research workspace</span></div>
          <div className="sidebar-note"><ShieldCheck size={17} /><span>Educational use<br />No clinical diagnosis</span></div>
          <span className="version-label">VERSION 1.0.0</span>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumbs"><span>Bioinformatics</span><ChevronRight size={14} /><strong>{navItems.find(item => item.id === activeTab)?.label}</strong></div>
          <div className="topbar-right"><span className="status-pill"><span className="status-dot" /> Local mode</span><span className="user-email">{account}</span><button className="text-button" onClick={()=>{localStorage.removeItem("bsi_demo_user");setAccount("")}}>Sign out</button><div className="avatar">{account.slice(0,1).toUpperCase()}</div></div>
        </header>

        <div className="page-content">
          <section className="hero">
            <div className="hero-copy">
              <span className="eyebrow"><Sparkles size={13} /> COMPUTATIONAL BIOLOGY STUDIO</span>
              <h1>Decode patterns.<br /><em>Discover biology.</em></h1>
              <p>A focused workspace for sequence exploration, molecular comparison and reproducible bioinformatics analysis.</p>
              <div className="hero-meta"><span><Activity size={15} /> Sequence analytics</span><span><Waves size={15} /> Pairwise alignment</span><span><Microscope size={15} /> Protein properties</span></div>
            </div>
            <div className="hero-art" aria-hidden="true">
              <div className="orb orb-one" /><div className="orb orb-two" />
              <div className="helix helix-a"><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
              <div className="helix helix-b"><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>
              <div className="art-label label-top">DNA / RNA</div><div className="art-label label-bottom">A T G C</div>
            </div>
          </section>

          {error && <div className="alert alert-error" role="alert"><CircleHelp size={18} /><span>{error}</span></div>}
          {notice && !error && <div className="alert alert-success" role="status"><CheckCircle2 size={18} /><span>{notice}</span></div>}

          {activeTab === 'overview' && (
            <>
              <div className="section-title-row"><div><span className="eyebrow">YOUR WORKSPACE</span><h2>Analysis overview</h2></div><span className="subtle-tag">01 / 05</span></div>
              <SequenceInput {...{ sequence, setSequence, sequenceType, setSequenceType }} onAnalyze={runAnalyze} loading={loading} />
              <div className="metrics-grid">
                <Metric label="Sequence length" value={analysis?.length?.toLocaleString() ?? '—'} hint="residues" />
                <Metric label="GC content" value={analysis?.gc_percent != null ? `${analysis.gc_percent}%` : '—'} hint="DNA / RNA" />
                <Metric label="Sequence type" value={analysis?.sequence_type?.toUpperCase() ?? '—'} hint="validated alphabet" />
                <Metric label="Distinct symbols" value={analysis?.composition?.length ?? '—'} hint="unique characters" />
              </div>
              <div className="two-column">
                <section className="panel">
                  <div className="panel-heading"><div><span className="eyebrow">COMPOSITION</span><h2>Residue distribution</h2></div><span className="icon-chip"><BarChart3 size={18} /></span></div>
                  <CompositionChart items={analysis?.composition} />
                  {analysis?.warnings?.map((warning, i) => <p className="warning-text" key={i}>Note: {warning}</p>)}
                </section>
                <section className="panel quick-actions">
                  <div className="panel-heading"><div><span className="eyebrow">QUICK ACTIONS</span><h2>Sequence utilities</h2></div><span className="icon-chip"><Terminal size={18} /></span></div>
                  <button className="action-row" onClick={() => runTransform('reverse_complement')} disabled={busy}><span className="action-icon"><ArrowLeftRight size={17} /></span><span><strong>Reverse complement</strong><small>Generate complementary DNA strand</small></span><ChevronRight size={16} /></button>
                  <button className="action-row" onClick={() => runTransform('transcribe')} disabled={busy}><span className="action-icon"><Activity size={17} /></span><span><strong>Transcribe to RNA</strong><small>Replace thymine with uracil</small></span><ChevronRight size={16} /></button>
                  <button className="action-row" onClick={runTranslate} disabled={busy}><span className="action-icon"><Code2 size={17} /></span><span><strong>Translate DNA</strong><small>Convert codons into amino acids</small></span><ChevronRight size={16} /></button>
                  {(transformResult || translation) && <div className="result-box"><div className="result-box-heading">Latest result <button onClick={() => { setTransformResult(''); setTranslation(null) }}>Clear</button></div><code>{transformResult || translation?.protein_sequence}</code></div>}
                </section>
              </div>
              <section className="panel feature-strip">
                <div className="feature-icon"><FlaskConical size={20} /></div><div><h3>Built for learning and exploration</h3><p>Each tool connects core bioinformatics concepts with transparent outputs you can inspect, compare, and export.</p></div><button className="text-button" onClick={() => setActiveTab('guide')}>Explore methods <ChevronRight size={16} /></button>
              </section>
            </>
          )}

          {activeTab === 'sequence' && (
            <>
              <div className="section-title-row"><div><span className="eyebrow">DNA / RNA TOOLKIT</span><h2>Sequence tools</h2><p>Run transformations, locate motifs, and inspect open reading frames.</p></div><span className="subtle-tag">02 / 05</span></div>
              <SequenceInput {...{ sequence, setSequence, sequenceType, setSequenceType }} onAnalyze={runAnalyze} loading={loading} />
              <div className="tool-grid">
                <section className="panel">
                  <div className="panel-heading"><div><span className="eyebrow">TRANSFORMATION</span><h2>DNA utilities</h2></div><span className="icon-chip"><ArrowLeftRight size={18} /></span></div>
                  <p className="muted">These operations require a valid DNA sequence.</p>
                  <div className="button-row wrap"><button className="button button-secondary" onClick={() => runTransform('reverse_complement')} disabled={busy}>Reverse complement</button><button className="button button-primary" onClick={() => runTransform('transcribe')} disabled={busy}>Transcribe to RNA</button></div>
                  {transformResult && <div className="result-box"><div className="result-box-heading">Result <button onClick={() => saveFile('sequence-result.txt', transformResult, 'text/plain')}>Download</button></div><code>{transformResult}</code></div>}
                </section>
                <section className="panel">
                  <div className="panel-heading"><div><span className="eyebrow">TRANSLATION</span><h2>DNA → protein</h2></div><span className="icon-chip"><Code2 size={18} /></span></div>
                  <p className="muted">Translate the selected DNA sequence in reading frame 1.</p>
                  <button className="button button-primary" onClick={runTranslate} disabled={busy}>Translate sequence</button>
                  {translation && <div className="result-box"><div className="result-box-heading">Protein sequence <button onClick={() => saveFile('translated-protein.fasta', `>translated_protein\n${translation.protein_sequence}\n`, 'text/plain')}>Download FASTA</button></div><code>{translation.protein_sequence || '(empty sequence)'}</code>{translation.warnings?.map((w, i) => <p className="warning-text" key={i}>{w}</p>)}</div>}
                </section>
                <section className="panel">
                  <div className="panel-heading"><div><span className="eyebrow">PATTERN SCAN</span><h2>Motif search</h2></div><span className="icon-chip"><Search size={18} /></span></div>
                  <label className="field-label" htmlFor="motif">Motif / pattern</label><input id="motif" value={motif} onChange={e => setMotif(e.target.value)} placeholder="e.g. ATG" />
                  <button className="button button-primary full-button" onClick={runMotif} disabled={busy}>Find motif</button>
                  {motifResult && <div className="result-box"><strong>{motifResult.count} match(es)</strong>{motifResult.positions.length ? <div className="position-list">{motifResult.positions.map((p, i) => <span key={i}>Position {p.start}–{p.end}</span>)}</div> : <p className="muted">No occurrences found.</p>}</div>}
                </section>
                <section className="panel">
                  <div className="panel-heading"><div><span className="eyebrow">CODING REGIONS</span><h2>ORF detection</h2></div><span className="icon-chip"><AlignLeft size={18} /></span></div>
                  <p className="muted">Find simple start-to-stop open reading frames across six frames.</p>
                  <button className="button button-primary" onClick={runORFs} disabled={busy}>Detect ORFs</button>
                  {orfResult && <div className="result-box"><strong>{orfResult.count} ORF(s) found</strong>{orfResult.orfs.length ? <div className="table-wrap"><table><thead><tr><th>Strand</th><th>Frame</th><th>Start</th><th>End</th><th>nt</th></tr></thead><tbody>{orfResult.orfs.slice(0, 20).map((o, i) => <tr key={i}><td>{o.strand}</td><td>{o.frame + 1}</td><td>{o.start}</td><td>{o.end}</td><td>{o.length_nt}</td></tr>)}</tbody></table>{orfResult.orfs.length > 20 && <p className="muted">Showing first 20 results.</p>}</div> : <p className="muted">No ORFs found at the current minimum length.</p>}</div>}
                </section>
              </div>
            </>
          )}

          {activeTab === 'alignment' && (
            <>
              <div className="section-title-row"><div><span className="eyebrow">PAIRWISE COMPARISON</span><h2>Sequence alignment</h2><p>Compare two sequences with global or local pairwise alignment.</p></div><span className="subtle-tag">03 / 05</span></div>
              <section className="panel">
                <div className="alignment-inputs">
                  <div><label className="field-label" htmlFor="seq-a">Sequence A</label><textarea id="seq-a" className="compact-textarea" value={seqA} onChange={e => setSeqA(e.target.value)} /></div>
                  <div><label className="field-label" htmlFor="seq-b">Sequence B</label><textarea id="seq-b" className="compact-textarea" value={seqB} onChange={e => setSeqB(e.target.value)} /></div>
                </div>
                <div className="settings-row">
                  <div><label className="field-label" htmlFor="align-mode">Alignment mode</label><select id="align-mode" value={alignMode} onChange={e => setAlignMode(e.target.value)}><option value="global">Global (Needleman–Wunsch style)</option><option value="local">Local (Smith–Waterman style)</option></select></div>
                  <div><label className="field-label" htmlFor="match-score">Match</label><input id="match-score" type="number" value={match} onChange={e => setMatch(e.target.value)} /></div>
                  <div><label className="field-label" htmlFor="mismatch-score">Mismatch</label><input id="mismatch-score" type="number" value={mismatch} onChange={e => setMismatch(e.target.value)} /></div>
                  <div><label className="field-label" htmlFor="gap-score">Gap</label><input id="gap-score" type="number" value={gap} onChange={e => setGap(e.target.value)} /></div>
                </div>
                <div className="button-row"><button className="button button-primary" onClick={runAlignment} disabled={busy}><GitCompareArrows size={16} /> Run alignment</button><button className="button button-secondary" onClick={() => { setSeqA('GATTACA'); setSeqB('GCATGCU'); setAlignMode('global') }}>Load example</button></div>
              </section>
              {alignment && <>
                <section className="panel alignment-result">
                  <div className="panel-heading"><div><span className="eyebrow">BEST ALIGNMENT</span><h2>{alignment.mode === 'global' ? 'Global alignment' : 'Local alignment'}</h2></div><div className="score-badge"><span>ALIGNMENT SCORE</span><strong>{alignment.score}</strong></div></div>
                  <div className="alignment-view"><div className="alignment-line"><span>A</span><code>{alignment.aligned_sequence_a}</code></div><div className="alignment-line match-line"><span></span><code>{alignment.match_line}</code></div><div className="alignment-line"><span>B</span><code>{alignment.aligned_sequence_b}</code></div></div>
                  <div className="alignment-legend"><span><b className="legend-match">|</b> Match</span><span><b className="legend-mismatch">.</b> Mismatch</span><span><b className="legend-gap">–</b> Gap</span></div>
                  <div className="result-meta"><span>Algorithm: {alignment.algorithm}</span><span>Optimal alignments: {alignment.alignment_count}</span><button className="text-button" onClick={() => saveFile('alignment-result.txt', alignment.formatted, 'text/plain')}>Download alignment <Download size={14} /></button></div>
                </section>
                <AlignmentWalkthrough alignment={alignment} />
              </>}
            </>
          )}

          {activeTab === 'protein' && (
            <>
              <div className="section-title-row"><div><span className="eyebrow">PROTEIN CHARACTERIZATION</span><h2>Protein explorer</h2><p>Inspect amino-acid composition and basic physicochemical properties.</p></div><span className="subtle-tag">04 / 05</span></div>
              <section className="panel">
                <div className="panel-heading"><div><span className="eyebrow">INPUT SEQUENCE</span><h2>Protein sequence</h2></div><span className="icon-chip"><Atom size={18} /></span></div>
                <textarea value={proteinSequence} onChange={e => setProteinSequence(e.target.value)} className="protein-textarea" spellCheck="false" placeholder="Enter one-letter amino-acid sequence" />
                <div className="input-footer"><span>{proteinSequence.replace(/\s/g, '').length} residues</span><button className="button button-primary" onClick={runProtein} disabled={busy}>Analyze protein</button></div>
              </section>
              {proteinResult && <>
                <div className="metrics-grid">
                  <Metric label="Length" value={proteinResult.length} hint="amino acids" />
                  <Metric label="Molecular weight" value={proteinResult.molecular_weight_da != null ? `${proteinResult.molecular_weight_da} Da` : 'N/A'} hint="estimated" />
                  <Metric label="Isoelectric point" value={proteinResult.isoelectric_point ?? 'N/A'} hint="theoretical pI" />
                  <Metric label="GRAVY" value={proteinResult.gravy ?? 'N/A'} hint="hydropathy score" />
                </div>
                <div className="two-column">
                  <section className="panel"><div className="panel-heading"><div><span className="eyebrow">COMPOSITION</span><h2>Amino-acid distribution</h2></div></div><CompositionChart items={proteinResult.composition} /></section>
                  <section className="panel"><div className="panel-heading"><div><span className="eyebrow">PROPERTIES</span><h2>Physicochemical profile</h2></div></div>
                    {proteinResult.properties_available ? <div className="property-list"><div><span>Aromaticity</span><strong>{proteinResult.aromaticity}</strong></div><div><span>Instability index</span><strong>{proteinResult.instability_index}</strong></div><div><span>Molecular weight</span><strong>{proteinResult.molecular_weight_da} Da</strong></div><div><span>Isoelectric point</span><strong>{proteinResult.isoelectric_point}</strong></div><div><span>GRAVY</span><strong>{proteinResult.gravy}</strong></div></div> : <p className="muted">{proteinResult.properties_note}</p>}
                    {proteinResult.warnings?.map((w, i) => <p className="warning-text" key={i}>{w}</p>)}
                    <button className="button button-secondary full-button" onClick={() => saveFile('protein-analysis.json', JSON.stringify(proteinResult, null, 2))}>Export protein report <Download size={15} /></button>
                  </section>
                </div>
              </>}
            </>
          )}

          {activeTab === 'advanced' && (
            <>
              <div className="section-title-row"><div><span className="eyebrow">PATTERN DISCOVERY</span><h2>Advanced sequence analytics</h2><p>Explore short sequence patterns and coding-region codon composition.</p></div><span className="subtle-tag">05 / 06</span></div>
              <SequenceInput {...{ sequence, setSequence, sequenceType, setSequenceType }} onAnalyze={runAnalyze} loading={loading} />
              <div className="tool-grid">
                <section className="panel analytics-card">
                  <div className="panel-heading"><div><span className="eyebrow">WORD FREQUENCY</span><h2>k-mer analysis</h2></div><span className="icon-chip"><BarChart3 size={18} /></span></div>
                  <p className="muted">Count every overlapping sequence word of a selected length. Ambiguous nucleotide windows are excluded.</p>
                  <label className="field-label" htmlFor="kmer-size">k-mer length</label>
                  <select id="kmer-size" value={kmerSize} onChange={e => setKmerSize(e.target.value)}><option value="2">2-mer</option><option value="3">3-mer</option><option value="4">4-mer</option><option value="5">5-mer</option><option value="6">6-mer</option></select>
                  {sequenceType === 'protein' && <p className="warning-text">Select DNA or RNA to run nucleotide k-mer analysis.</p>}
                  <button className="button button-primary full-button" onClick={runKmerAnalysis} disabled={busy || sequenceType === 'protein'}>Calculate k-mer profile</button>
                  {kmerResult && <div className="result-box">
                    <div className="result-box-heading">Most frequent patterns <span>{kmerResult.valid_windows} valid windows</span></div>
                    <div className="kmer-list">{kmerResult.results.slice(0, 12).map(row => <div className="kmer-row" key={row.kmer}><code>{row.kmer}</code><div className="composition-track"><div className="composition-fill" style={{width: `${row.frequency_percent}%`}} /></div><strong>{row.count}</strong><small>{row.frequency_percent}%</small></div>)}</div>
                    <button className="text-button" onClick={() => saveFile('kmer-profile.json', JSON.stringify(kmerResult, null, 2))}>Export k-mer results <Download size={14}/></button>
                  </div>}
                </section>
                <section className="panel analytics-card">
                  <div className="panel-heading"><div><span className="eyebrow">CODING SEQUENCE</span><h2>Codon usage profile</h2></div><span className="icon-chip"><Atom size={18} /></span></div>
                  <p className="muted">Summarize complete, unambiguous DNA codons using the standard genetic code. This is descriptive, not organism-specific bias estimation.</p>
                  <button className="button button-primary full-button" onClick={runCodonAnalysis} disabled={busy || sequenceType !== 'dna'}>Analyze codon usage</button>
                  {sequenceType !== 'dna' && <p className="warning-text">Select DNA as the sequence type to run codon analysis.</p>}
                  {codonResult && <div className="result-box">
                    <div className="result-box-heading">Codon summary <span>{codonResult.codon_count} complete codons</span></div>
                    <div className="table-wrap"><table><thead><tr><th>Codon</th><th>Count</th><th>Per 1,000</th></tr></thead><tbody>{codonResult.codons.filter(c => c.count > 0).sort((a,b) => b.count-a.count).slice(0,16).map(c => <tr key={c.codon}><td><code>{c.codon}</code></td><td>{c.count}</td><td>{c.frequency_per_thousand}</td></tr>)}</tbody></table></div>
                    <button className="text-button" onClick={() => saveFile('codon-usage.json', JSON.stringify(codonResult, null, 2))}>Export codon profile <Download size={14}/></button>
                    {codonResult.warnings?.map((w,i) => <p className="warning-text" key={i}>{w}</p>)}
                  </div>}
                </section>
              </div>
              <section className="panel note-panel"><ShieldCheck size={20}/><div><h3>Interpretation note</h3><p>k-mer counts depend on sequence length and composition. Codon usage in this tool reports counts and frequencies for the submitted sequence only; biological interpretation requires organism context and suitable reference data.</p></div></section>
            </>
          )}

          {activeTab === 'msa' && (
            <><div className="section-title-row"><div><span className="eyebrow">SEQUENCE COMPARISON</span><h2>Multiple Sequence Alignment</h2><p>Prepare homologous sequences and inspect alignment workflows.</p></div></div><section className="panel"><h3>FASTA sequence set</h3><textarea className="sequence-textarea" rows="8" value={msaSequences} onChange={e=>setMsaSequences(e.target.value)}/><button className="button button-primary" onClick={()=>{const records=msaSequences.trim().split(/(?=^>)/m).filter(Boolean).map(x=>({name:x.match(/^>(.*)/)?.[1]||'Sequence',seq:x.replace(/^>.*\n?/,'').replace(/\s/g,'')}));const ok=records.length>=2&&records.every(x=>x.seq.length);setNotice(ok?`${records.length} FASTA records validated. Lengths: ${records.map(x=>x.seq.length).join(', ')}.`:'Provide at least two non-empty FASTA records.');setError(ok?'':'Invalid FASTA set.')}}>Validate FASTA set</button><div className="walkthrough-note">For a true MSA, connect a validated aligner such as MUSCLE or Clustal Omega. This page validates input and explains the workflow; it does not fabricate an alignment.</div></section><section className="panel"><h3>Multiple alignment workflow</h3><table><thead><tr><th>Step</th><th>Process</th><th>Explanation</th></tr></thead><tbody><tr><td>1</td><td>Collect homologous sequences</td><td>Choose sequences related by ancestry or function.</td></tr><tr><td>2</td><td>Prepare FASTA</td><td>Check identifiers, alphabets and sequence lengths.</td></tr><tr><td>3</td><td>Run MUSCLE / Clustal Omega</td><td>Align all sequences using a dedicated MSA algorithm.</td></tr><tr><td>4</td><td>Inspect conserved columns</td><td>Identify conserved residues and variable regions.</td></tr><tr><td>5</td><td>Export aligned FASTA</td><td>Reuse the alignment in phylogenetic analysis.</td></tr></tbody></table></section></>
          )}
          {activeTab === 'phylo' && (
            <><div className="section-title-row"><div><span className="eyebrow">EVOLUTIONARY ANALYSIS</span><h2>Phylogenetic analysis</h2><p>Compare distance-based tree construction methods.</p></div></div><section className="panel"><div className="panel-heading"><div><h3>Tree construction method</h3><p className="muted">Select an algorithm to view its step-by-step workflow.</p></div><select value={phyloMode} onChange={e=>setPhyloMode(e.target.value)}><option value="upgma">UPGMA</option><option value="nj">Neighbor Joining</option></select></div><h3>{phyloMode==='upgma'?'UPGMA — Unweighted Pair Group Method with Arithmetic Mean':'Neighbor Joining (NJ)'}</h3><p>{phyloMode==='upgma'?'UPGMA repeatedly joins the closest clusters and updates distances using arithmetic means weighted by cluster sizes. It creates a rooted ultrametric tree and assumes a constant evolutionary rate.':'Neighbor Joining chooses pairs using a criterion that accounts for each taxon’s total distance to all other taxa. It is not constrained to an ultrametric tree.'}</p><table><thead><tr><th>Step</th><th>Process</th><th>Explanation</th></tr></thead><tbody>{(phyloMode==='upgma'?[['1','Distance matrix','Calculate pairwise evolutionary distances.'],['2','Find minimum distance','Select the closest pair of taxa/clusters.'],['3','Merge clusters','Join the selected pair at half their distance.'],['4','Update distances','Use cluster-size-weighted arithmetic means.'],['5','Repeat','Continue until one cluster remains.']]:[['1','Distance matrix','Start with pairwise distances.'],['2','Calculate row sums','Sum each taxon’s distances to all others.'],['3','Select neighbors','Apply the neighbor-joining criterion.'],['4','Calculate branch lengths','Estimate each selected taxon’s branch to the new node.'],['5','Reduce matrix','Replace the pair with the joined node and repeat.']]).map(r=><tr key={r[0]}><td>{r[0]}</td><td><strong>{r[1]}</strong></td><td>{r[2]}</td></tr>)}</tbody></table><div className="walkthrough-note">A real phylogenetic tree requires a distance matrix derived from aligned homologous sequences. This educational module explains both algorithms; it does not invent a tree without input data.</div></section><section className="panel"><h3>Tree interpretation</h3><ul><li>Check sequence homology and alignment quality.</li><li>Bootstrap resampling can estimate branch support.</li><li>Branch lengths represent estimated evolutionary change.</li><li>UPGMA requires the molecular-clock assumption; Neighbor Joining does not.</li></ul><p className="muted">Newick export and interactive tree rendering are suitable next integrations with a validated inference engine.</p></section></>
          )}
          {activeTab === 'sequencing' && (
            <><div className="section-title-row"><div><span className="eyebrow">READ PROCESSING</span><h2>Sequencing & genome assembly</h2><p>Explore sequencing technologies and read-quality concepts.</p></div></div><section className="panel"><h3>DNA read quick check</h3><textarea className="sequence-textarea" rows="3" value={readSequence} onChange={e=>setReadSequence(e.target.value.toUpperCase())}/><div className="alignment-summary-grid"><div><strong>{readSequence.length}</strong><span>Read length</span></div><div><strong>{readSequence?((readSequence.match(/[GC]/gi)||[]).length/readSequence.length*100).toFixed(1):'0'}%</strong><span>GC content</span></div><div><strong>{(readSequence.match(/N/gi)||[]).length}</strong><span>Ambiguous N</span></div><div><strong>{readSequence&&/^[ACGTN]+$/i.test(readSequence)?'Valid':'Check'}</strong><span>Alphabet</span></div></div></section><section className="panel"><h3>Sequencing technology comparison</h3><table><thead><tr><th>Technology</th><th>Principle</th><th>Use / note</th></tr></thead><tbody><tr><td>Sanger</td><td>ddNTP chain termination</td><td>Targeted sequencing; fragments resolved by electrophoresis.</td></tr><tr><td>Illumina</td><td>Sequencing by synthesis</td><td>High-throughput short reads.</td></tr><tr><td>Pyrosequencing</td><td>Light generated on nucleotide incorporation</td><td>Signal intensity reflects incorporated nucleotide count.</td></tr><tr><td>PacBio</td><td>Single-molecule real-time sequencing</td><td>Long reads for complex regions and assembly.</td></tr><tr><td>Oxford Nanopore</td><td>Ionic-current changes</td><td>Long-read and real-time sequencing.</td></tr></tbody></table></section><section className="panel"><h3>Genome assembly workflow</h3><table><thead><tr><th>Stage</th><th>Tool / concept</th><th>Purpose</th></tr></thead><tbody><tr><td>1</td><td>FastQC</td><td>Inspect quality, adapters and sequence composition.</td></tr><tr><td>2</td><td>Read trimming</td><td>Remove adapters and low-quality ends.</td></tr><tr><td>3</td><td>De novo assembly</td><td>Construct contigs using overlap or de Bruijn graph approaches.</td></tr><tr><td>4</td><td>SPAdes / MEGAHIT / Velvet</td><td>Example assemblers covered in the course material.</td></tr><tr><td>5</td><td>QUAST</td><td>Assess assembly statistics and contiguity.</td></tr></tbody></table></section></>
          )}
          {activeTab === 'omics' && (
            <><div className="section-title-row"><div><span className="eyebrow">GENOME & FUNCTIONAL ANALYSIS</span><h2>Genomics, transcriptomics & metagenomics</h2><p>Course-linked analysis workflows.</p></div></div><div className="guide-grid"><article className="panel guide-card"><div className="guide-number">01</div><h3>BLAST & sequence search</h3><p>Compare a query against a reference database. Interpret E-value, bit score, query coverage and percent identity together.</p><strong>Integration:</strong> NCBI BLAST API or local BLAST+.</article><article className="panel guide-card"><div className="guide-number">02</div><h3>Metagenomics</h3><p>Classify reads taxonomically against a reference database, summarize abundance and visualize community composition.</p></article><article className="panel guide-card"><div className="guide-number">03</div><h3>RNA-Seq differential expression</h3><p>Count matrix and metadata → filtering → DESeq2 normalization/model → log2 fold change and adjusted p-values → volcano plot → annotation.</p></article><article className="panel guide-card"><div className="guide-number">04</div><h3>Pathway enrichment</h3><p>Interpret gene lists using Gene Ontology, KEGG and Reactome. Define the background universe and correct for multiple testing.</p></article><article className="panel guide-card"><div className="guide-number">05</div><h3>Variant & cancer genomics</h3><p>Explore variant call summaries, MAF files, oncoplots and gene-level mutation patterns. This is not clinical variant interpretation.</p></article><article className="panel guide-card"><div className="guide-number">06</div><h3>Structural bioinformatics</h3><p>Explore PDB structures, chain separation, ligand context, structural superposition, RMSD and docking concepts.</p></article><article className="panel guide-card"><div className="guide-number">07</div><h3>Machine learning & PCA</h3><p>Use PCA for dimensionality reduction and hierarchical/k-means clustering for exploratory grouping. Scale features when units differ.</p></article></div></>
          )}

          {activeTab === 'integrations' && <AdvancedWorkflows />}

          {activeTab === 'guide' && (
            <>
              <div className="section-title-row"><div><span className="eyebrow">LEARN THE METHODS</span><h2>Method guide</h2><p>Short explanations of the algorithms used in this educational workspace.</p></div><span className="subtle-tag">06 / 06</span></div>
              <div className="guide-grid">
                <article className="panel guide-card"><div className="guide-number">01</div><h3>Sequence composition</h3><p>Counts each symbol and summarizes sequence length. GC percentage is the proportion of G and C nucleotides among sequence positions.</p><code>GC% = (G + C) / sequence length × 100</code></article>
                <article className="panel guide-card"><div className="guide-number">02</div><h3>Reverse complement</h3><p>Reverses the DNA sequence and replaces each nucleotide with its complementary base: A↔T and C↔G. IUPAC ambiguity symbols are also supported.</p></article>
                <article className="panel guide-card"><div className="guide-number">03</div><h3>Translation</h3><p>Reads the sequence in triplets called codons and maps each codon to an amino acid using the standard genetic code. Different organisms can use different genetic codes.</p></article>
                <article className="panel guide-card"><div className="guide-number">04</div><h3>Open reading frames</h3><p>The simple ORF scanner looks for ATG start codons and in-frame stop codons on both DNA strands. Real gene prediction is more complex.</p></article>
                <article className="panel guide-card"><div className="guide-number">05</div><h3>Global alignment</h3><p>Global alignment attempts to align sequences across their full lengths. It is useful when sequences are expected to be similar across their entire length.</p></article>
                <article className="panel guide-card"><div className="guide-number">06</div><h3>Local alignment</h3><p>Local alignment identifies the highest-scoring matching subsections of sequences, which can be useful when only a region is conserved.</p></article>
                <article className="panel guide-card"><div className="guide-number">07</div><h3>k-mer frequency</h3><p>Slides a window of k residues across a nucleotide sequence and counts each overlapping word. Ambiguous nucleotide windows are excluded from the frequency denominator.</p><code>Windows = sequence length − k + 1</code></article>
                <article className="panel guide-card"><div className="guide-number">08</div><h3>Codon usage</h3><p>Counts complete, unambiguous triplets in a DNA sequence and reports their frequency per thousand codons. Stop codons are included in the descriptive count.</p><code>Per 1,000 = codon count / valid codons × 1,000</code></article>
              </div>
              <div className="section-title-row"><div><span className="eyebrow">LECTURER NOTES · CHAPTERS 4–7</span><h2>Additional bioinformatics concepts</h2><p>Study-linked explanations following the topics in the uploaded theory notes.</p></div></div>
              <div className="guide-grid">
                <article className="panel guide-card"><div className="guide-number">09</div><h3>Multiple Sequence Alignment (MSA)</h3><p>MSA extends pairwise alignment to more than two sequences. The aim is to align all sequences in a specified set and seek an alignment that maximizes the score. The notes identify CLUSTAL as a popular multiple-alignment tool.</p><p><strong>Important:</strong> Computational complexity grows rapidly with the number and length of sequences, so exhaustive optimal alignment is not feasible for even modest datasets.</p></article>
                <article className="panel guide-card"><div className="guide-number">10</div><h3>Phylogenetic trees</h3><p>A phylogeny is a tree describing the sequence of speciation events that led to a set of present-day species. The theory notes discuss diversity, mutation, selection, common ancestry and the tree of life.</p><p><strong>Tree components:</strong> Leaves represent current-day species or taxa; internal branching points represent inferred ancestral splits.</p></article>
                <article className="panel guide-card"><div className="guide-number">11</div><h3>Protein structure and secondary structure</h3><p>The notes describe four levels: primary, secondary, tertiary and quaternary structure. Alpha helices are local structures maintained by hydrogen bonding within a protein chain. Beta sheets can involve sequence-distant regions or several chains.</p><p><strong>DSSP states:</strong> H (alpha helix), G (3₁₀ helix), I (pi helix), E (beta strand), B (bridge), T (turn), S (bend), C (coil).</p></article>
                <article className="panel guide-card"><div className="guide-number">12</div><h3>Secondary structure prediction</h3><p>The input is a primary protein sequence; the goal is to predict secondary-structure states such as coil (C), alpha helix (H) and beta strand (E). Methods listed in the notes include Chou–Fasman, GOR, nearest-neighbour methods, neural networks, SVM and HMM.</p><p><strong>Applications:</strong> support tertiary-structure prediction, protein function prediction, classification and prediction of structural change.</p></article>
                <article className="panel guide-card"><div className="guide-number">13</div><h3>Sanger (dideoxy) sequencing</h3><p>The four stages in the notes are denaturation, primer attachment and extension, termination, and gel electrophoresis. ddNTPs lack a 3′ hydroxyl group; when incorporated, they terminate chain extension. The four reactions can be separated into lanes and read from the bottom up.</p></article>
                <article className="panel guide-card"><div className="guide-number">14</div><h3>Shotgun sequencing</h3><p>DNA is randomly broken into smaller fragments. Sequencing produces reads, and overlapping regions are identified to reconstruct the original sequence.</p></article>
                <article className="panel guide-card"><div className="guide-number">15</div><h3>Second-generation sequencing: Pyrosequencing</h3><p>Pyrosequencing is sequencing by synthesis. The notes explain that light is generated during nucleotide incorporation and that the light signal is proportional to the number of incorporated nucleotides. Advantages listed include parallel processing, automation and no need for gel electrophoresis.</p></article>
                <article className="panel guide-card"><div className="guide-number">16</div><h3>Protein structure prediction techniques</h3><p>The notes mention experimental techniques including X-ray crystallography and NMR, and computational prediction approaches including statistical methods, neural networks, SVM and HMM. Prediction helps address the gap between known sequences and experimentally determined structures.</p></article>
              </div>
              <section className="panel note-panel"><ShieldCheck size={20}/><div><h3>Future practical modules</h3><p>To turn these theory topics into working research tools, the next modules should include MSA with CLUSTAL-compatible output, phylogenetic tree construction and visualization, protein secondary-structure prediction, and sequencing-read quality / assembly exploration. These require dedicated algorithms and, where appropriate, external tools or reference databases; they are not presented as completed analyses in this version.</p></div></section>
              <section className="panel note-panel"><ShieldCheck size={20} /><div><h3>Interpret results carefully</h3><p>Sequence quality, ambiguous residues, scoring parameters and biological context affect interpretation. This tool does not make clinical predictions or replace expert analysis.</p></div></section>
            </>
          )}

          <footer className="footer"><span>© 2026 BioSequence Insight Lab</span><span><ClipboardList size={14} /> Built for bioinformatics learning</span><button onClick={() => { setAnalysis(null); setTransformResult(''); setTranslation(null); setOrfResult(null); setMotifResult(null); setProteinResult(null); setAlignment(null); setKmerResult(null); setCodonResult(null); setError(''); setNotice('') }}>Reset results</button></footer>
        </div>
      </main>
    </div>
  )
}

export default App
