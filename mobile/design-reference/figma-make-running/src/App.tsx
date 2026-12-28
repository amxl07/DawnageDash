import { useEffect, useRef, useState, type ReactNode } from 'react'

type IconName =
  | 'home' | 'check' | 'training' | 'food' | 'user' | 'bolt' | 'scale'
  | 'water' | 'steps' | 'arrow' | 'calendar' | 'clock' | 'sun' | 'moon'
  | 'plus' | 'minus' | 'flame' | 'camera' | 'chart' | 'bell' | 'clipboard' | 'close' | 'list' | 'play' | 'calculator' | 'undo' | 'eye' | 'eyeOff' | 'search' | 'run'

const paths: Record<IconName, ReactNode> = {
  home: <><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></>,
  check: <><circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16.5 9"/></>,
  training: <><path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12"/></>,
  food: <><path d="M7 3v8M4 3v5a3 3 0 0 0 6 0V3M7 11v10M16 3v18M16 3c3 1 4 4 4 7h-4"/></>,
  user: <><circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/></>,
  bolt: <path d="m13 2-8 12h7l-1 8 8-12h-7z"/>,
  scale: <><path d="M5 7h14l1 14H4L5 7Z"/><path d="M9 7a3 3 0 0 1 6 0M12 11v3"/></>,
  water: <path d="M12 2S5 10 5 15a7 7 0 0 0 14 0c0-5-7-13-7-13Z"/>,
  steps: <><path d="M8 13c-2 1-4 .4-5-1.5S3 7 5.5 6 10 8 10 10s-.5 2-2 3ZM16 18c2 1 4 .4 5-1.5s0-4.5-2.5-5.5-4.5 2-4.5 4 .5 2 2 3Z"/><path d="M7 6V3M11 6l1-3M17 11V8M21 12l1-2"/></>,
  arrow: <path d="m9 18 6-6-6-6"/>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M8 3v4M16 3v4M3 10h18"/></>,
  clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
  sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>,
  moon: <path d="M20 15.5A9 9 0 0 1 8.5 4 9 9 0 1 0 20 15.5Z"/>,
  plus: <path d="M12 5v14M5 12h14"/>,
  minus: <path d="M5 12h14"/>,
  flame: <path d="M13 2s1 4-2 7c-2-2-3-3-3-3s-4 4-4 9a8 8 0 0 0 16 0c0-5-3-8-7-13Z"/>,
  camera: <><rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="4"/><path d="m8 6 1.5-2h5L16 6"/></>,
  chart: <><path d="M4 19V9M10 19V5M16 19v-7M22 19V2"/></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
  clipboard: <><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2h6v2M9 10h6M9 14h6"/></>,
  close: <path d="m6 6 12 12M18 6 6 18"/>,
  list: <><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/></>,
  play: <path d="m8 5 11 7-11 7z"/>,
  calculator: <><rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 11h.01M12 11h.01M16 11h.01M8 15h.01M12 15h.01M16 15h.01M8 19h.01M12 19h.01M16 19h.01"/></>,
  undo: <><path d="M9 7 4 12l5 5"/><path d="M20 17a8 8 0 0 0-16-5"/></>,
  eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></>,
  eyeOff: <><path d="m3 3 18 18"/><path d="M10.5 6.2A10.8 10.8 0 0 1 12 6c6.5 0 10 6 10 6a16 16 0 0 1-2.1 2.8M6.6 6.6C3.6 8.4 2 12 2 12s3.5 6 10 6c1.7 0 3.2-.4 4.5-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>,
  search: <><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></>,
  run: <><path d="M3 14 6 7c.5-1 1.5-1 2-.3l2.8 3.8 2.4-1.5 3 3.7 4 1.1c1 .3 1.8 1 1.8 2.2v2H3z"/><path d="M3 15h19M11 11l-1 1m4-1-1 1m3.5.5-.8.8"/></>,
}

function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{paths[name]}</svg>
}

const tabs = [
  { id: 'home', label: 'Home', icon: 'home' },
  { id: 'checkin', label: 'Check in', icon: 'check' },
  { id: 'training', label: 'Training', icon: 'training' },
  { id: 'nutrition', label: 'Nutrition', icon: 'food' },
  { id: 'you', label: 'You', icon: 'user' },
] as const

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>
}

function SectionTitle({ children, link }: { children: ReactNode; link?: string }) {
  return <div className="section-title"><h2>{children}</h2>{link && <button>{link}</button>}</div>
}

function Status({ local = false }: { local?: boolean }) {
  return <span className={`status ${local ? 'local' : ''}`}><Icon name={local ? 'clock' : 'check'} size={13}/>{local ? 'Saved on this device' : 'Synced'}</span>
}

function BrandLogo({ theme }: { theme:string }) {
  return <img className="brand-logo" src={theme==='dark'?'/dawnage-logo-white.png':'/dawnage-logo-black.png'} alt="Dawnage"/>
}

function Header({ title, theme }: { title?: string; theme: string }) {
  return <header className="topbar">
    <BrandLogo theme={theme}/>
    {title && <h1 className="page-title">{title}</h1>}
  </header>
}

type AuthMode = 'signin'|'create'|'verify'|'forgot'|'forgotSent'|'update'

function EntryBrand({ theme }: { theme:string }) {
  return <div className="entry-brand"><BrandLogo theme={theme}/></div>
}

function AuthScreen({ theme, toggleTheme, onSignIn, onVerified }: { theme:string; toggleTheme:()=>void; onSignIn:()=>void; onVerified:()=>void }) {
  const [mode,setMode]=useState<AuthMode>('signin')
  const [showPassword,setShowPassword]=useState(false)
  const [countryOpen,setCountryOpen]=useState(false)
  const [countrySearch,setCountrySearch]=useState('')
  const [country,setCountry]=useState({code:'+91',name:'India'})
  const [notice,setNotice]=useState('')
  const [fields,setFields]=useState({name:'',email:'',phone:'',password:'',confirm:''})
  const [errors,setErrors]=useState<Record<string,string>>({})
  const inputRefs=useRef<(HTMLInputElement|null)[]>([])
  const countries=[
    {code:'+91',name:'India'},{code:'+44',name:'United Kingdom'},{code:'+1',name:'United States'},
    {code:'+61',name:'Australia'},{code:'+65',name:'Singapore'},{code:'+971',name:'United Arab Emirates'},
  ].filter(item=>`${item.name} ${item.code}`.toLowerCase().includes(countrySearch.toLowerCase()))
  const update=(key:string,value:string)=>{setFields(current=>({...current,[key]:value}));setErrors(current=>({...current,[key]:''}))}
  const nextField=(index:number,event:React.KeyboardEvent<HTMLInputElement>)=>{if(event.key==='Enter'&&inputRefs.current[index+1]){event.preventDefault();inputRefs.current[index+1]?.focus()}}
  const validEmail=fields.email.includes('@')&&fields.email.includes('.')
  const validate=(creating=false)=>{
    const next:Record<string,string>={}
    if(!validEmail)next.email='Enter a valid email address.'
    if(fields.password.length<6)next.password='Password must be at least 6 characters.'
    if(creating&&fields.password!==fields.confirm)next.confirm='Passwords do not match.'
    setErrors(next)
    return Object.keys(next).length===0
  }
  const submit=(event:React.FormEvent)=>{event.preventDefault();if(mode==='signin'&&validate())onSignIn();if(mode==='create'&&validate(true))setMode('verify');if(mode==='forgot'){if(!validEmail)setErrors({email:'Enter a valid email address.'});else setMode('forgotSent')}if(mode==='update'&&validate(true)){setNotice('Your password has been updated.');setMode('signin')}}
  const input=(label:string,key:keyof typeof fields,index:number,type='text',hint?:string)=><label className="auth-field"><span>{label}</span><div className="auth-input"><input ref={node=>{inputRefs.current[index]=node}} type={type} value={fields[key]} placeholder={key==='email'?'name@example.com':key==='name'?'Your full name':''} onChange={event=>update(key,event.target.value)} onKeyDown={event=>nextField(index,event)}/></div>{hint&&<small>{hint}</small>}{errors[key]&&<small className="field-error">{errors[key]}</small>}</label>
  const passwordInput=(label:string,key:'password'|'confirm',index:number)=><label className="auth-field"><span>{label}</span><div className="auth-input"><input ref={node=>{inputRefs.current[index]=node}} type={showPassword?'text':'password'} value={fields[key]} onChange={event=>update(key,event.target.value)} onKeyDown={event=>nextField(index,event)}/><button type="button" onClick={()=>setShowPassword(!showPassword)} aria-label={showPassword?'Hide password':'Show password'}><Icon name={showPassword?'eyeOff':'eye'} size={19}/></button></div>{key==='password'&&mode==='create'&&<small>At least 6 characters</small>}{errors[key]&&<small className="field-error">{errors[key]}</small>}</label>

  const copy:Record<AuthMode,{eyebrow:string;headline:string;line:string}> = {
    signin:{eyebrow:'DAWNAGE DAILY',headline:'Welcome back.',line:'Check in, train, and stay connected to your coach.'},
    create:{eyebrow:'YOUR DAWNAGE ACCOUNT',headline:'Start with clarity.',line:'Create your private account. You decide when your program begins.'},
    verify:{eyebrow:'ONE LAST STEP',headline:'Verify your email',line:'Your private Dawnage account is almost ready.'},
    forgot:{eyebrow:'ACCOUNT RECOVERY',headline:'Reset your password.',line:'We’ll send a private reset link to your email.'},
    forgotSent:{eyebrow:'CHECK YOUR INBOX',headline:'Reset link sent.',line:'Use the link in your email to choose a new password.'},
    update:{eyebrow:'ACCOUNT RECOVERY',headline:'Choose a new password.',line:'Use something secure that you can remember.'},
  }
  const current=copy[mode]
  return <main className="entry-screen">
    <EntryBrand theme={theme}/>
    <div className="auth-copy"><span className="eyebrow">{current.eyebrow}</span><h1>{current.headline}</h1><p>{current.line}</p></div>
    {mode==='verify'?<div className="verify-content">
      <p>We sent a verification link to <strong>{fields.email}</strong></p>
      <Card className="next-steps"><small>WHAT HAPPENS NEXT</small>{[['1','Open the email from Dawnage'],['2','Tap the private verification link'],['3','Return here to finish setup']].map(([n,text])=><div key={n}><span>{n}</span><p>{text}</p></div>)}</Card>
      {notice&&<p className="auth-notice"><Icon name="check" size={15}/>{notice}</p>}
      <button className="secondary" onClick={()=>setNotice('A new verification email is on its way.')}>Resend verification email</button>
      <button className="auth-text-button" onClick={()=>setMode('create')}>Use a different email</button>
      <button className="primary demo-verify" onClick={onVerified}>I’ve verified</button>
      <button className="auth-link" onClick={()=>setMode('signin')}>Back to sign in</button>
    </div>:mode==='forgotSent'?<div className="forgot-confirm">
      <div className="mail-disc"><Icon name="check" size={28}/></div><p>Reset instructions are on their way to <strong>{fields.email}</strong>.</p>
      <button className="primary" onClick={()=>setMode('update')}>Open reset link</button><button className="auth-link" onClick={()=>setMode('signin')}>Back to sign in</button>
    </div>:<form className="auth-form" onSubmit={submit}>
      {mode==='create'&&input('Full name','name',0)}
      {input('Email','email',mode==='create'?1:0,'email')}
      {mode==='create'&&<label className="auth-field"><span>Phone number</span><div className="phone-input"><button type="button" onClick={()=>setCountryOpen(true)}>{country.code}<Icon name="arrow" size={14}/></button><input ref={node=>{inputRefs.current[2]=node}} inputMode="tel" value={fields.phone} onChange={event=>update('phone',event.target.value)} onKeyDown={event=>nextField(2,event)} placeholder="98765 43210"/></div></label>}
      {mode!=='forgot'&&passwordInput(mode==='update'?'New password':'Password','password',mode==='create'?3:1)}
      {(mode==='create'||mode==='update')&&passwordInput('Confirm password','confirm',mode==='create'?4:2)}
      {mode==='signin'&&<button className="forgot-link" type="button" onClick={()=>setMode('forgot')}>Forgot password?</button>}
      <button className="primary auth-submit" type="submit">{mode==='signin'?'Sign in':mode==='create'?'Create my account':mode==='forgot'?'Send reset link':'Update password'}</button>
      {notice&&<p className="auth-notice"><Icon name="check" size={15}/>{notice}</p>}
      {mode==='signin'&&<button className="auth-link" type="button" onClick={()=>setMode('create')}>New to Dawnage? <strong>Create an account</strong></button>}
      {mode==='create'&&<button className="auth-link" type="button" onClick={()=>setMode('signin')}>Already have an account? <strong>Sign in</strong></button>}
      {(mode==='forgot'||mode==='update')&&<button className="auth-link" type="button" onClick={()=>setMode('signin')}>Back to sign in</button>}
    </form>}
    {countryOpen&&<div className="sheet-layer" onClick={()=>setCountryOpen(false)}><section className="country-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><h2>Country code</h2><label><Icon name="search" size={18}/><input autoFocus placeholder="Search country" value={countrySearch} onChange={event=>setCountrySearch(event.target.value)}/></label><div>{countries.map(item=><button key={item.name} onClick={()=>{setCountry(item);setCountryOpen(false)}}><span>{item.name}</span><strong>{item.code}</strong>{country.name===item.name&&<Icon name="check" size={17}/>}</button>)}</div></section></div>}
  </main>
}

function SetupFlow({ theme, toggleTheme, onFinish }: { theme:string; toggleTheme:()=>void; onFinish:(target:'home'|'checkin')=>void }) {
  const [step,setStep]=useState(1)
  const [goal,setGoal]=useState('')
  const [startChoice,setStartChoice]=useState<'checkin'|'wait'>('checkin')
  const [timezone,setTimezone]=useState('Asia/Kolkata')
  const goals=[
    ['flame','Fat loss','Build habits that support sustainable change.'],
    ['training','Build muscle','Get stronger with purposeful training.'],
    ['chart','Performance','Train for what you want to do better.'],
    ['calendar','Consistency','Find a routine that fits your life.'],
  ]
  const continueFlow=()=>{if(step<3)setStep(step+1);else onFinish(startChoice==='checkin'?'checkin':'home')}
  return <main className="setup-screen">
    <EntryBrand theme={theme}/>
    <div className="setup-progress"><div><span>SETUP</span><b>Step {step} of 3</b></div><i><span style={{width:`${step/3*100}%`}}/></i></div>
    <div className="setup-body">
      {step===1&&<><h1>Make this your beginning.</h1><p>Choose a focus. Your coach will help shape the plan.</p><div className="goal-options">{goals.map(([icon,title,copy])=><button className={goal===title?'selected':''} onClick={()=>setGoal(title)} key={title}><span className="goal-icon"><Icon name={icon as IconName}/></span><span><strong>{title}</strong><small>{copy}</small></span>{goal===title&&<span className="goal-check"><Icon name="check" size={17}/></span>}</button>)}</div></>}
      {step===2&&<><h1>A little each day.<br/>A clearer way forward.</h1><p>Two simple habits, with your coach alongside you.</p><div className="setup-explain">{[
        ['01','Check in with your day','Share how you felt, slept, trained and ate. Your first submitted check-in starts Day 1.'],
        ['02','Log as you train','Record every set as you go, with a rest timer.'],
        ['03','Connect with your coach','Your coach sees your check-ins and shapes your plan.'],
      ].map(([n,title,copy])=><div key={n}><span>{n}</span><p><strong>{title}</strong><small>{copy}</small></p></div>)}</div><p className="setup-reassurance">No perfect days required. Just a clearer picture of you.</p></>}
      {step===3&&<><h1>Your Day 1.<br/>When you’re ready.</h1><p>Your first submitted check-in starts your program. You choose when to begin.</p><div className="start-choices">
        <button className={startChoice==='checkin'?'selected':''} onClick={()=>setStartChoice('checkin')}><span><strong>Start with a check-in</strong><small>Begin on your own today. Day 1 starts when you submit, even if your coach hasn’t connected yet.</small></span>{startChoice==='checkin'&&<span className="goal-check"><Icon name="check" size={17}/></span>}</button>
        <button className={startChoice==='wait'?'selected':''} onClick={()=>setStartChoice('wait')}><span><strong>Wait for my coach</strong><small>Explore your Home and learn how check-ins work. Your program stays unstarted until your first submission.</small></span>{startChoice==='wait'&&<span className="goal-check"><Icon name="check" size={17}/></span>}</button>
      </div><button className="timezone-row" onClick={()=>setTimezone(timezone==='Asia/Kolkata'?'Europe/London':'Asia/Kolkata')}><span><small>Your timezone</small><strong>{timezone}</strong></span><b>Change</b></button></>}
    </div>
    <footer className="setup-footer"><button onClick={()=>setStep(Math.max(1,step-1))} disabled={step===1}>Back</button><button className="primary" disabled={step===1&&!goal} onClick={continueFlow}>{step===3?(startChoice==='checkin'?'Start my first check-in':'Go to my Home'):'Continue'}</button>{step===1&&!goal&&<small>Choose a focus to continue.</small>}</footer>
  </main>
}

type PreviewState = 'normal'|'loading'|'offline'|'attention'|'error'|'empty'

function Home({ onNavigate, onStartWorkout, onAssessment, previewState, onClearPreview, runningToday }: { onNavigate: (tab: string) => void; onStartWorkout: () => void; onAssessment:()=>void; previewState:PreviewState; onClearPreview:()=>void; runningToday?: { date:Date; upper:boolean; logged:boolean; onRun:()=>void } }) {
  const days = [
    ['Mon','10','done'], ['Tue','11','done'], ['Wed','12','done'], ['Thu','13','miss'],
    ['Fri','14','today'], ['Sat','15','future'], ['Sun','16','future'],
  ]
  if(previewState==='loading')return <main className="content home-content"><div className="state-heading-skeleton"/><div className="skeleton hero-skeleton"/><div className="skeleton-actions">{[1,2,3,4].map(item=><i className="skeleton" key={item}/>)}</div><div className="skeleton card-skeleton"/><div className="skeleton card-skeleton short"/></main>
  if(previewState==='empty')return <main className="content home-content"><div className="date-profile"><p>Friday, 14 June</p><button className="avatar">A</button></div><div className="shared-empty"><span className="list-icon"><Icon name="home"/></span><h1>Your day starts here.</h1><p>Your check-ins, training and coaching updates will appear as your program gets underway.</p></div></main>
  if(previewState==='error')return <main className="content home-content"><div className="date-profile"><p>Friday, 14 June</p><button className="avatar">A</button></div><Card className="shared-error"><span className="list-icon"><Icon name="training"/></span><h1>Your plan couldn’t load.</h1><p>Your daily record is still available.</p><button className="primary" onClick={()=>onNavigate('checkin')}>Open daily record</button><button className="retry-state" onClick={onClearPreview}>Try again</button></Card></main>
  return <main className="content home-content">
    <div className="date-profile">
      <p>{runningToday ? new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long'}).format(runningToday.date) : 'Friday, 14 June'}</p><button className="avatar" onClick={() => onNavigate('you')}>AS</button>
    </div>
    <div className="greeting">
      <h1>Good morning,<br/>Asha</h1>
      <span className="day-pill">Day 12</span>
    </div>

    <Card className="goal-card">
      <div className="goal-top"><button className="goal-entry" onClick={() => onNavigate('checkin')}><h2>You're 3 of 4 sessions<br/>into this week</h2><small>Check in for today</small></button><button className="icon-button orange" onClick={() => onNavigate('checkin')}><Icon name="bolt"/></button></div>
      <div className="progress-row"><div className="progress"><span/></div><strong>3<span>/4</span></strong></div>
    </Card>

    <div className="quick-actions">
      {[
        ['check','Check in','checkin'], ['training','Workout','training'], ['food','Meals','nutrition'], ['scale','Weigh-in','you']
      ].map(([icon,label,dest]) => <button key={label} onClick={() => onNavigate(dest)}><span><Icon name={icon as IconName}/></span><small>{label}</small></button>)}
    </div>

    <Card className="coach-note">
      <div className="coach-avatar">R</div><div className="rings"/>
      <span className="coach-pill">Riya, your coach</span>
      <p>Your lower-body plan is ready. Keep the first session controlled and leave a little in reserve.</p>
      <div className="coach-buttons"><button onClick={() => {}}>Not now</button><button onClick={() => onNavigate('training')}>Open plan</button></div>
    </Card>

    <SectionTitle link="Your plan">Your training</SectionTitle>
    {runningToday ? <Card className="session-card run-home">
      <span className="eyebrow">TODAY</span>
      {runningToday.upper && <div className="run-home-row"><span className="list-icon"><Icon name="training" size={19}/></span><span><strong>Upper day</strong><small>6 exercises</small></span><RunButton onClick={onStartWorkout}>Start</RunButton></div>}
      <div className="run-home-row"><span className="list-icon run-accent"><Icon name="run" size={19}/></span><span><strong>Zone 2 run</strong><small>25 min · RPE 4</small></span><RunButton tone={runningToday.logged?'text':'primary'} onClick={runningToday.onRun}>{runningToday.logged?'View run':'Log run'}</RunButton></div>
    </Card> : <Card className="session-card">
      <div><span className="eyebrow">NEXT SESSION</span><h3>Day 3 — Lower</h3><p>6 exercises · about 50 min</p></div>
      <button className="primary small" onClick={onStartWorkout}>Start session</button>
    </Card>}

    <SectionTitle link="History">This week</SectionTitle>
    <div className="week-strip">
      {days.map(([day,date,state]) => <div className={state} key={day}><small>{day}</small><strong>{date}</strong>{state === 'done' ? <span className="day-check"><Icon name="check" size={12}/></span> : state === 'miss' ? <span className="miss-dot"/> : state === 'today' ? <span className="today-plus"><Icon name="plus" size={12}/></span> : <span/>}</div>)}
    </div>

    <div className="metric-grid">
      <Card className="metric-card">
        <span>Steps</span><strong>7,420</strong>
        <div className="mini-ring"><b>74%</b></div>
      </Card>
      <Card className="metric-card weight-card">
        <span>Morning weight</span><strong>72.4 <small>kg</small></strong>
        <div className="bars">{[12,20,17,25,22,31,27].map((h,i)=><i key={i} className={i===6?'accent':''} style={{height:h}}/>)}</div>
      </Card>
    </div>

    <Card className="weekly-card">
      <div className="arcs"><i/><b/></div>
      <div className="weekly-legend"><span>This week</span><p><i className="black"/>Training <b>3/4</b> sessions</p><p><i className="orange-dot"/>Check-ins <b>5/7</b> days</p></div>
    </Card>

    <button className="assessment" onClick={onAssessment}>
      <span className="list-icon"><Icon name="clipboard"/></span>
      <span><small>A fuller picture of you</small><strong>Assessment · 4 of 10 sections</strong></span><Icon name="arrow"/>
    </button>
  </main>
}

type CheckInAnswers = Record<string, string>
type ChoiceQuestion = { kind:'choice'; id:string; group:string; kicker:string; question:string; hint:string; choices:string[]; low?:string; high?:string }
type MetricQuestion = { kind:'metric'; id:string; group:string; kicker:string; question:string; hint:string; last:number; unit:string; increment:number; decimals?:number }
type NoteQuestion = { kind:'note'; id:string; group:string; kicker:string; question:string; hint:string }
type CheckInQuestion = ChoiceQuestion | MetricQuestion | NoteQuestion

const checkInQuestions: CheckInQuestion[] = [
  { kind:'choice', id:'energy', group:'Readiness', kicker:'How you feel', question:'How is your energy?', hint:'Go with your first instinct.', choices:['Low','Steady','Good','High'], low:'Running low', high:'Full of energy' },
  { kind:'choice', id:'sleep', group:'Recovery', kicker:'Last night', question:'How did you sleep?', hint:'Quality matters more than the exact hours.', choices:['Poorly','Restless','Okay','Restful'], low:'Poor sleep', high:'Deeply rested' },
  { kind:'choice', id:'stress', group:'Readiness', kicker:'Right now', question:'Where is your stress?', hint:'There is no right answer here.', choices:['Low','Manageable','Elevated','High'], low:'At ease', high:'Under pressure' },
  { kind:'choice', id:'hunger', group:'Recovery', kicker:'Today', question:'How is your hunger?', hint:'Think about the day as a whole.', choices:['Low','Normal','Hungry','Very hungry'], low:'Not hungry', high:'Very hungry' },
  { kind:'choice', id:'digestion', group:'Recovery', kicker:'Recovery', question:'How is your digestion?', hint:'Choose the closest match.', choices:['Normal','Bloated','Constipated','Unsettled'] },
  { kind:'choice', id:'training', group:'Training & nutrition', kicker:'Movement', question:'Did you train today?', hint:'Rest days are part of the plan.', choices:['Done','Cardio','Rest day','Not today'] },
  { kind:'choice', id:'nutrition', group:'Training & nutrition', kicker:'Nutrition', question:'How closely did you follow your plan?', hint:'An honest answer helps Riya coach you.', choices:['Not today','Somewhat','Mostly','On plan'], low:'Off plan', high:'On plan' },
  { kind:'metric', id:'weight', group:'Readiness', kicker:'Morning measure', question:'Morning weight', hint:'Use today’s reading, if you have it.', last:72.6, unit:'kg', increment:.1, decimals:1 },
  { kind:'metric', id:'steps', group:'Training & nutrition', kicker:'Movement', question:'Steps', hint:'A close estimate is enough.', last:7420, unit:'steps', increment:500 },
  { kind:'metric', id:'water', group:'Recovery', kicker:'Hydration', question:'Water', hint:'How much have you had today?', last:2.4, unit:'L', increment:.1, decimals:1 },
  { kind:'metric', id:'calories', group:'Training & nutrition', kicker:'Nutrition', question:'Calories', hint:'Use your best estimate for today.', last:2080, unit:'kcal', increment:50 },
  { kind:'note', id:'note', group:'Note', kicker:'Optional note', question:'Anything to tell your coach?', hint:'A thought, question, or context for today.' },
]

const summaryLabels: Record<string,string> = {
  energy:'Energy', sleep:'Sleep', stress:'Stress', hunger:'Hunger', digestion:'Digestion',
  training:'Training', nutrition:'Nutrition', weight:'Weight', steps:'Steps', water:'Water', calories:'Calories', note:'Coach note'
}

const completedAnswers: CheckInAnswers = {
  energy:'Good', sleep:'Restful', stress:'Manageable', hunger:'Normal', digestion:'Normal', training:'Done', nutrition:'Mostly',
  weight:'72.4 kg', steps:'8,120 steps', water:'2.6 L', calories:'2,100 kcal', note:'Knee felt good during warm-up.'
}

function CheckInHistory({ onClose }: { onClose: () => void }) {
  const marked = [2,3,5,6,9,10,11,12,14]
  const [month,setMonth] = useState(1)
  const [selected,setSelected] = useState<string|null>(null)
  const records = [
    ['Friday, 14 June','Good energy · 72.4 kg','Synced'], ['Wednesday, 12 June','Steady energy · 72.6 kg','Synced'],
    ['Tuesday, 11 June','Low energy · 72.8 kg','Saved here'], ['Monday, 10 June','Good energy · 72.7 kg','Synced'],
  ]
  if(selected)return <main className="content checkin-history record-detail">
    <div className="history-heading"><button onClick={()=>setSelected(null)}><Icon name="arrow" size={19}/></button><div><small>READ-ONLY RECORD</small><h1>{selected}</h1></div></div>
    <Status/><Card className="today-summary"><div className="summary-heading"><div><small>DAY 12</small><h2>Daily check-in</h2></div></div><div className="summary-grid">{Object.entries(completedAnswers).slice(0,11).map(([id,value])=><div key={id}><span>{summaryLabels[id]}</span><strong>{value}</strong></div>)}</div></Card>
    <Card className="record-note"><small>NOTE FOR RIYA</small><p>Knee felt good during warm-up.</p></Card>
  </main>
  return <main className="content checkin-history">
    <div className="history-heading"><button onClick={onClose}><Icon name="arrow" size={19}/></button><div><small>YOUR RECORDS</small><h1>Check-in history</h1></div></div>
    <Card className="calendar-card">
      <div className="calendar-title"><button onClick={()=>setMonth(Math.max(0,month-1))}><Icon name="arrow" size={17}/></button><strong>{['May 2025','June 2025','July 2025'][month]}</strong><button onClick={()=>setMonth(Math.min(2,month+1))}><Icon name="arrow" size={17}/></button></div>
      <div className="calendar-grid calendar-labels">{['M','T','W','T','F','S','S'].map((x,i)=><span key={`${x}${i}`}>{x}</span>)}</div>
      <div className="calendar-grid">{Array.from({length:35},(_,i) => { const day=i-5; return day>0&&day<=30?<button className={`${marked.includes(day)?'marked':''} ${day===14?'today':''}`} key={i}>{day}{marked.includes(day)&&<Icon name="check" size={10}/>}</button>:<span key={i}/> })}</div>
    </Card>
    <SectionTitle>Past days</SectionTitle>
    <div className="record-list">{records.map(([date,detail,status])=><button key={date} onClick={()=>setSelected(date)}><span><strong>{date}</strong><small>{detail}</small></span><span className={`status ${status==='Saved here'?'local':''}`}><Icon name={status==='Saved here'?'clock':'check'} size={12}/>{status}</span><Icon name="arrow" size={17}/></button>)}</div>
  </main>
}

function CheckIn({ done, setDone, draft, setDraft, onNavigate, isOnline }: {
  done:boolean; setDone:(value:boolean)=>void; draft:CheckInAnswers; setDraft:(value:CheckInAnswers)=>void; onNavigate:(tab:string)=>void; isOnline:boolean
}) {
  const draftCount = Object.keys(draft).length
  const [step,setStep] = useState(Math.min(draftCount,7))
  const [answers,setAnswers] = useState<CheckInAnswers>(done?completedAnswers:draft)
  const [confirming,setConfirming] = useState(false)
  const [justFinished,setJustFinished] = useState(false)
  const [showResume,setShowResume] = useState(!done&&draftCount>0)
  const [history,setHistory] = useState(false)
  const [sheetOpen,setSheetOpen] = useState(false)
  const [selectedMetric,setSelectedMetric] = useState<MetricQuestion|null>(null)
  const [typing,setTyping] = useState(false)
  const [metricValue,setMetricValue] = useState(0)
  const touchStart = useRef(0)
  const repeatTimer = useRef<number|null>(null)
  const choiceQuestions=checkInQuestions.filter((item):item is ChoiceQuestion=>item.kind==='choice')
  const metricQuestions=checkInQuestions.filter((item):item is MetricQuestion=>item.kind==='metric')
  const totalSteps=8
  const question = choiceQuestions[step]
  const numbersStep=step===7
  const reviewing = step===totalSteps
  const encouragement = ['A quick honest check-in is enough.','Notice what is true today.','Consistency builds a clearer picture.'][step%3]

  const choose = (value:string) => {
    const next={...answers,[question.id]:value}; setAnswers(next); setDraft(next); setConfirming(true)
    window.setTimeout(()=>{setConfirming(false);setStep(current=>Math.min(current+1,totalSteps))},400)
  }
  const edit=(index=0)=>{setDone(false);setJustFinished(false);setStep(index)}
  const openMetric=(item:MetricQuestion)=>{setSelectedMetric(item);setMetricValue(Number.parseFloat(answers[item.id])||item.last);setTyping(false);setSheetOpen(true)}
  const changeMetric=(amount:number)=>{if(!selectedMetric)return;setMetricValue(current=>Math.max(0,Number((current+amount).toFixed(selectedMetric.decimals??0))))}
  const stopRepeat=()=>{if(repeatTimer.current)window.clearInterval(repeatTimer.current);repeatTimer.current=null}
  const startRepeat=(amount:number)=>{changeMetric(amount);repeatTimer.current=window.setInterval(()=>changeMetric(amount),130)}
  const saveMetric=(item:MetricQuestion,value=metricValue)=>{const formatted=`${value.toLocaleString('en-US',{minimumFractionDigits:item.decimals??0,maximumFractionDigits:item.decimals??0})} ${item.unit}`;const next={...answers,[item.id]:formatted};setAnswers(next);setDraft(next);setSheetOpen(false);setSelectedMetric(null)}
  const sameNumbers=()=>{const next={...answers};metricQuestions.forEach(item=>{next[item.id]=`${item.last.toLocaleString('en-US',{minimumFractionDigits:item.decimals??0,maximumFractionDigits:item.decimals??0})} ${item.unit}`});setAnswers(next);setDraft(next);setStep(totalSteps)}

  if(history)return <CheckInHistory onClose={()=>setHistory(false)}/>
  if(done)return <main className="content checkin-summary">
    <button className="summary-history-link" onClick={()=>setHistory(true)}>History</button>
    <div className={`completion-mark ${justFinished?'arrive draw':''}`}><Icon name="check" size={32}/></div><span className="day-pill">Day 12</span>
    <h1>{justFinished?'Day 12 recorded':'Today is recorded.'}</h1><p>{justFinished?'A clear picture of today, saved.':'Your check-in is ready for Riya.'}</p><Status local={!isOnline}/>
    <Card className="week-reward"><div className="reward-days">{['M','T','W','T','F','S','S'].map((day,index)=><div className={index<5?'filled':''} key={`${day}${index}`}><span>{day}</span><i>{index<5?<Icon name="check" size={11}/>:index+10}</i></div>)}</div><strong>5 <span>of 7 days this week</span></strong><small>A weekly count, held gently.</small></Card>
    <Card className="insight-card"><span className="list-icon"><Icon name="chart" size={19}/></span><p><small>COMPARED WITH LAST WEEK</small><strong>Sleep 7.4 h, up 0.6 h</strong><span>Your recovery is moving in a steady direction.</span></p></Card>
    <div className="finish-actions"><button className="primary" onClick={()=>onNavigate('home')}>Back to Home</button><button className="secondary" onClick={()=>onNavigate('training')}>Start today’s session</button></div>
    <button className="edit-record" onClick={()=>edit()}>Edit today’s check-in</button>
  </main>

  if(showResume)return <main className="content resume-view">
    <div className="resume-heading"><span className="day-pill">Day 12</span></div><p>Friday, 14 June</p><h1>Continue where<br/>you left off.</h1><p>Your answers are saved on this device.</p>
    <Card className="resume-card"><div className="resume-icon"><Icon name="check" size={24}/></div><div><small>DAILY CHECK-IN</small><h2>{Math.min(step,8)} of 8 answered</h2><p>Your next answer is ready when you are.</p></div><div className="resume-progress"><span style={{width:`${Math.min(step,8)/8*100}%`}}/></div><button className="primary" onClick={()=>setShowResume(false)}>Continue check-in</button></Card>
    <button className="start-over" onClick={()=>{setAnswers({});setDraft({});setStep(0);setShowResume(false)}}>Start again</button>
  </main>

  const groups=['Readiness','Recovery','Training & nutrition','Your numbers']
  const answerFor=(item:CheckInQuestion)=>answers[item.id]||(item.kind==='note'?'No note':'Not answered')
  return <main className={`content checkin-flow ${reviewing?'is-reviewing':''}`} onTouchStart={event=>{touchStart.current=event.changedTouches[0].clientX}} onTouchEnd={event=>{if(!sheetOpen&&event.changedTouches[0].clientX-touchStart.current>70&&step>0)setStep(step-1)}}>
    <div className="ritual-top simplified"><span>Friday, 14 June</span><p>{reviewing?'Take one last look.':encouragement}</p><div className="ritual-meta"><b>{reviewing?'8 of 8':`${step+1} of 8`}</b></div><div className="ritual-progress"><span style={{width:`${reviewing?100:((step+1)/8)*100}%`}}/></div></div>
    {!reviewing?<div className={`question-stage ${confirming?'confirming':''}`} key={numbersStep?'numbers':question.id}><div className="stack-card stack-back-two"/><div className="stack-card stack-back-one"/><Card className={`ritual-card ${numbersStep?'numbers-card':''}`}>{numbersStep?<><span className="question-kicker">YOUR NUMBERS</span><h1>Your numbers</h1><p>Review today’s numbers. Tap any row to adjust it.</p><div className="numbers-list">{metricQuestions.map(item=><button key={item.id} onClick={()=>openMetric(item)}><span><strong>{summaryLabels[item.id]}</strong><small>Last time · {item.last.toLocaleString()} {item.unit}</small></span><b>{answers[item.id]||`${item.last.toLocaleString()} ${item.unit}`}</b><Icon name="arrow" size={17}/></button>)}</div><button className="same-all" onClick={sameNumbers}><Icon name="clock" size={17}/>All same as last time</button><button className="primary" onClick={()=>setStep(totalSteps)}>Continue</button></>:<><span className="question-kicker">{question.kicker}</span><h1>{question.question}</h1><p>{question.hint}</p><div className={`choice-grid ${question.id==='digestion'||question.id==='training'?'compact':''}`}>{question.choices.map((choice,index)=><button className={answers[question.id]===choice?'selected':''} key={choice} onClick={()=>choose(choice)}><span>{choice}</span>{answers[question.id]===choice&&<Icon name="check" size={17}/>} {question.low&&index===0&&<small>{question.low}</small>}{question.high&&index===question.choices.length-1&&<small>{question.high}</small>}</button>)}</div></>}</Card>{step>0&&<button className="back-link" onClick={()=>setStep(step-1)}>Back</button>}</div>:<div className="review-stage"><div className="review-intro"><div className="review-check"><Icon name="check" size={23}/></div><h1>That’s today.</h1><p>A quick, honest picture for you and Riya.</p></div>{groups.map(group=><div className="review-group" key={group}><small>{group}</small><div>{checkInQuestions.filter(item=>item.kind!=='note').map((item,index)=>((group==='Your numbers'&&item.kind==='metric')||item.group===group&&item.kind==='choice')&&<button key={item.id} onClick={()=>setStep(item.kind==='metric'?7:index)}><span>{summaryLabels[item.id]}</span><strong>{answerFor(item)}</strong></button>)}</div></div>)}<div className="submit-footer"><button className="primary" onClick={()=>{setJustFinished(true);setDone(true);setDraft(answers)}}>Submit check-in</button><p><Icon name={isOnline?'check':'clock'} size={13}/>{isOnline?'Synced':'Saved on this device'}</p></div></div>}
    {sheetOpen&&selectedMetric&&<div className="sheet-layer" onClick={()=>{stopRepeat();setSheetOpen(false)}}><section className="stepper-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><span className="question-kicker">{selectedMetric.question}</span><p>Last time <b>{selectedMetric.last.toLocaleString()} {selectedMetric.unit}</b></p>{typing?<label className="type-metric"><input autoFocus type="number" value={metricValue} step={selectedMetric.increment} onChange={event=>setMetricValue(Number(event.target.value))}/><span>{selectedMetric.unit}</span></label>:<div className="large-stepper"><button aria-label={`Decrease ${selectedMetric.question}`} onPointerDown={()=>startRepeat(-selectedMetric.increment)} onPointerUp={stopRepeat} onPointerLeave={stopRepeat} onPointerCancel={stopRepeat}><Icon name="minus" size={28}/></button><div><strong>{metricValue.toLocaleString('en-US',{minimumFractionDigits:selectedMetric.decimals??0,maximumFractionDigits:selectedMetric.decimals??0})}</strong><span>{selectedMetric.unit}</span></div><button aria-label={`Increase ${selectedMetric.question}`} onPointerDown={()=>startRepeat(selectedMetric.increment)} onPointerUp={stopRepeat} onPointerLeave={stopRepeat} onPointerCancel={stopRepeat}><Icon name="plus" size={28}/></button></div>}<button className="type-it" onClick={()=>setTyping(!typing)}>{typing?'Use stepper':'Type it'}</button><button className="primary" onClick={()=>saveMetric(selectedMetric)}>Use this value</button></section></div>}
  </main>
}

type LoggerSet = { id:number; warmup?:boolean; weight:number; reps:number; done:boolean; best?:boolean }
type LoggerExercise = { name:string; target:string; last:string; rest:number; timed?:boolean }

const loggerExercises: LoggerExercise[] = [
  {name:'Back squat',target:'4 × 8 · 60 kg · rest 90 s',last:'60 kg × 8, 8, 7',rest:90},
  {name:'Romanian deadlift',target:'3 × 10 · 55 kg · rest 90 s',last:'52.5 kg × 10, 10, 9',rest:90},
  {name:'Reverse lunge',target:'3 × 10 / side · 16 kg · rest 60 s',last:'14 kg × 10, 10, 10',rest:60},
  {name:'Leg curl',target:'3 × 12 · 35 kg · rest 60 s',last:'35 kg × 12, 11, 10',rest:60},
  {name:'Wall sit',target:'3 × 45 s · rest 45 s',last:'45 s, 42 s, 40 s',rest:45,timed:true},
  {name:'Standing calf raise',target:'3 × 15 · 40 kg · rest 45 s',last:'40 kg × 15, 14, 13',rest:45},
]

const upperLoggerExercises: LoggerExercise[] = [
  {name:'Bench press',target:'4 × 8 · 35 kg · rest 90 s',last:'35 kg × 8, 8, 8',rest:90},
  {name:'Lat pulldown',target:'3 × 10 · 35 kg · rest 90 s',last:'35 kg × 10, 10, 9',rest:90},
  {name:'Seated cable row',target:'3 × 10 · 30 kg · rest 60 s',last:'30 kg × 10, 10, 9',rest:60},
  {name:'Dumbbell shoulder press',target:'3 × 12 · 10 kg · rest 60 s',last:'10 kg × 12, 12, 10',rest:60},
  {name:'Dumbbell lateral raise',target:'3 × 12 · 5 kg · rest 45 s',last:'5 kg × 12, 12, 11',rest:45},
  {name:'Cable triceps pushdown',target:'3 × 15 · 15 kg · rest 45 s',last:'15 kg × 15, 15, 14',rest:45},
]

const buildLoggerSets = (resume:boolean, exercises:LoggerExercise[], upper:boolean): Record<number,LoggerSet[]> => Object.fromEntries(exercises.map((exercise,index)=>{
  const count=index===0?5:3
  return [index,Array.from({length:count},(_,setIndex)=>({
    id:setIndex+1,warmup:index===0&&setIndex===0,weight:upper?(index===0&&setIndex===0?20:Number.parseFloat(exercise.target.split(' · ')[1])):exercise.timed?0:index===0?(setIndex===0?30:60):index===1?55:index===2?16:index===3?35:40,
    reps:upper?Number.parseFloat(exercise.target.split(' × ')[1]):exercise.timed?45:index===0?8:index===5?15:index===3?12:10,done:resume?(index===0||index===1&&setIndex===0):false,
  }))]
}))

function WorkoutLogger({ resume, onClose, isOnline, upper = false }: { resume:boolean; onClose:(saved:boolean)=>void; isOnline:boolean; upper?:boolean }) {
  const exercises=upper?upperLoggerExercises:loggerExercises
  const workoutTitle=upper?'Upper day':'Day 3 — Lower'
  const [stage,setStage]=useState<'start'|'active'|'review'|'summary'|'saved'>(resume?'active':'start')
  const [exerciseIndex,setExerciseIndex]=useState(resume?1:0)
  const [sets,setSets]=useState<Record<number,LoggerSet[]>>(()=>buildLoggerSets(resume,exercises,upper))
  const [elapsed,setElapsed]=useState(resume?1142:0)
  const [rest,setRest]=useState<number|null>(null)
  const [restTotal,setRestTotal]=useState(90)
  const [effort,setEffort]=useState('')
  const [helper,setHelper]=useState<'overview'|'notes'|'demo'|'plate'|'options'|'replace'|'add'|null>(null)
  const [editing,setEditing]=useState<{setId:number;field:'weight'|'reps'}|null>(null)
  const [editValue,setEditValue]=useState(0)
  const [editTyping,setEditTyping]=useState(false)
  const [undo,setUndo]=useState<{set:LoggerSet;index:number}|null>(null)
  const [finishEffort,setFinishEffort]=useState(7)
  const [autoRest,setAutoRest]=useState(true)
  const [timedRunning,setTimedRunning]=useState(false)
  const [plateLoad,setPlateLoad]=useState(60)
  const [barWeight,setBarWeight]=useState(20)
  const repeatTimer=useRef<number|null>(null)
  const swipeStart=useRef(0)
  const rowSwipe=useRef(0)
  const exercise=exercises[exerciseIndex]
  const exerciseSets=sets[exerciseIndex]
  const currentIndex=Math.max(0,exerciseSets.findIndex(set=>!set.done))
  const currentSet=exerciseSets[currentIndex]
  const totalSets=Object.values(sets).flat().length
  const completedSets=Object.values(sets).flat().filter(set=>set.done).length
  const volume=upper?Object.values(sets).flat().reduce((total,set)=>total+(set.done?set.weight*set.reps:0),0).toLocaleString():'4,860'
  const formatTime=(seconds:number)=>`${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`

  useEffect(()=>{
    if(stage!=='active')return
    const timer=window.setInterval(()=>setElapsed(value=>value+1),1000)
    return()=>window.clearInterval(timer)
  },[stage])
  useEffect(()=>{
    if(rest===null||rest<=0)return
    const timer=window.setInterval(()=>setRest(value=>value===null?null:Math.max(0,value-1)),1000)
    return()=>window.clearInterval(timer)
  },[rest])
  useEffect(()=>{
    if(!timedRunning)return
    const timer=window.setInterval(()=>setSets(current=>({...current,[exerciseIndex]:current[exerciseIndex].map(set=>{
      if(set.id!==currentSet.id)return set
      const next=Math.max(0,set.reps-1)
      if(next===0)setTimedRunning(false)
      return {...set,reps:next}
    })})),1000)
    return()=>window.clearInterval(timer)
  },[timedRunning,exerciseIndex,currentSet?.id])
  useEffect(()=>{
    if(!undo)return
    const timer=window.setTimeout(()=>setUndo(null),5000)
    return()=>window.clearTimeout(timer)
  },[undo])

  const changeExercise=(direction:number)=>{
    setExerciseIndex(index=>Math.max(0,Math.min(exercises.length-1,index+direction)))
    setEffort('');setTimedRunning(false)
  }
  const completeSet=(setId:number)=>{
    const target=exerciseSets.find(set=>set.id===setId)
    if(!target)return
    const best=!target.warmup&&target.weight>Number.parseFloat(exercise.last)
    const next=exerciseSets.map(set=>set.id===setId?{...set,done:!set.done,best:!set.done&&best}:set)
    setSets(current=>({...current,[exerciseIndex]:next}))
    if(!target.done){
      setEffort('')
      if(autoRest){setRest(exercise.rest);setRestTotal(exercise.rest)}
      if(next.every(set=>set.done)&&exerciseIndex<exercises.length-1)window.setTimeout(()=>setExerciseIndex(index=>index+1),650)
    }
  }
  const openEditor=(set:LoggerSet,field:'weight'|'reps')=>{setEditing({setId:set.id,field});setEditValue(set[field]);setEditTyping(false)}
  const adjustEdit=(amount:number)=>setEditValue(value=>Math.max(0,Number((value+amount).toFixed(1))))
  const stopRepeat=()=>{if(repeatTimer.current)window.clearInterval(repeatTimer.current);repeatTimer.current=null}
  const startRepeat=(amount:number)=>{adjustEdit(amount);repeatTimer.current=window.setInterval(()=>adjustEdit(amount),130)}
  const saveEdit=()=>{
    if(!editing)return
    setSets(current=>({...current,[exerciseIndex]:current[exerciseIndex].map(set=>set.id===editing.setId?{...set,[editing.field]:editValue}:set)}))
    setEditing(null)
  }
  const removeSet=(setId:number)=>{
    const index=exerciseSets.findIndex(set=>set.id===setId)
    if(exerciseSets.length<=1)return
    setUndo({set:exerciseSets[index],index})
    setSets(current=>({...current,[exerciseIndex]:current[exerciseIndex].filter(set=>set.id!==setId)}))
  }
  const undoRemove=()=>{if(!undo)return;setSets(current=>{const copy=[...current[exerciseIndex]];copy.splice(undo.index,0,undo.set);return {...current,[exerciseIndex]:copy}});setUndo(null)}

  if(stage==='start')return <main className="workout-full workout-start">
    <button className="workout-close" onClick={()=>onClose(true)}><Icon name="close"/></button>
    <span className="eyebrow">TODAY’S PLAN</span><h1>{workoutTitle}</h1><p>6 exercises · about {upper?45:50} min</p>
    <Card className="coach-workout-note"><div className="coach-avatar-small">R</div><div><small>RIYA’S NOTE</small><p>Keep the first working sets controlled. Strong positions matter more than adding load today.</p></div></Card>
    <div className="start-exercise-list">{exercises.map((item,index)=><div key={item.name}><span>{String(index+1).padStart(2,'0')}</span><p><strong>{item.name}</strong><small>{item.target}</small></p></div>)}</div>
    <div className="workout-start-footer"><button className="primary" onClick={()=>setStage('active')}>Start</button><p>Your progress saves on this device.</p></div>
  </main>

  if(stage==='review')return <main className="workout-full workout-review">
    <button className="workout-close" onClick={()=>setStage('active')}><Icon name="close"/></button><span className="eyebrow">BEFORE YOU FINISH</span><h1>Review workout</h1><p>Check the completed and incomplete work before saving.</p>
    <Card className="review-workout-list">{exercises.map((item,index)=>{const done=sets[index].filter(set=>set.done).length;return <button key={item.name} onClick={()=>{setExerciseIndex(index);setStage('active')}}><span className={done===sets[index].length?'complete':''}>{done===sets[index].length?<Icon name="check" size={16}/>:index+1}</span><p><strong>{item.name}</strong><small>{done} of {sets[index].length} sets completed</small></p><Icon name="arrow" size={18}/></button>})}</Card>
    <div className="review-workout-footer"><button className="primary" onClick={()=>setStage('summary')}>Finish anyway</button><button onClick={()=>setStage('active')}>Go back</button></div>
  </main>

  if(stage==='summary')return <main className="workout-full workout-summary">
    <div className="summary-check"><Icon name="check" size={28}/></div><span className="eyebrow">SESSION COMPLETE</span><h1>Strong work,<br/>Asha.</h1>
    <div className="workout-stats"><div><strong>{formatTime(elapsed)}</strong><span>Duration</span></div><div><strong>{completedSets}</strong><span>Sets</span></div><div><strong>{volume}</strong><span>Volume · kg</span></div></div>
    {!upper&&<Card className="bests-card"><span className="list-icon"><Icon name="chart"/></span><div><small>THIS SESSION’S BEST</small><strong>Romanian deadlift · 55 kg × 10</strong><p>2.5 kg above your last session.</p></div></Card>}
    <div className="finish-rating"><h2>How hard was today?</h2><div>{[1,2,3,4,5,6,7,8,9,10].map(value=><button className={finishEffort===value?'selected':''} onClick={()=>setFinishEffort(value)} key={value}>{value}</button>)}</div><p><span>Comfortable</span><span>Max effort</span></p></div>
    <button className="primary save-workout" onClick={()=>setStage('saved')}>Save workout</button>
  </main>

  if(stage==='saved')return <main className="workout-full workout-saved">
    <div className="completion-mark arrive draw"><Icon name="check" size={34}/></div><h1>{isOnline?'Workout saved and synced':'Saved on this device'}</h1><p>{isOnline?'Riya can now see today’s session.':'It will sync when you are back online.'}</p><Status local={!isOnline}/>
    <Card className="saved-session-card"><small>{workoutTitle.toUpperCase()}</small><strong>{completedSets} sets · {volume} kg volume</strong><span>{formatTime(elapsed)} total time</span></Card>
    <button className="primary" onClick={()=>onClose(true)}>Back to Training</button>
  </main>

  return <main className="workout-full workout-active" onTouchStart={event=>{swipeStart.current=event.changedTouches[0].clientX}} onTouchEnd={event=>{const distance=event.changedTouches[0].clientX-swipeStart.current;if(Math.abs(distance)>70)changeExercise(distance<0?1:-1)}}>
    <header className="logger-header"><button onClick={()=>onClose(false)}><Icon name="close"/></button><div><strong>{workoutTitle}</strong><span>{formatTime(elapsed)}</span></div><button onClick={()=>setHelper('overview')}><Icon name="list"/></button></header>
    <div className="logger-progress"><div><span>Exercise {exerciseIndex+1} of {exercises.length}</span><b>{completedSets}/{totalSets} sets</b></div><i><span style={{width:`${(exerciseIndex+1)/exercises.length*100}%`}}/></i></div>
    <section className="exercise-head"><div className="exercise-count">{String(exerciseIndex+1).padStart(2,'0')}</div><h1>{exercise.name}</h1><p>{exercise.target}</p><small>Last time: {exercise.last}</small><div><button onClick={()=>setHelper('notes')}><Icon name="clipboard" size={17}/>Coach notes</button><button onClick={()=>setHelper('demo')}><Icon name="play" size={17}/>Demo</button></div></section>
    <section className="set-list">
      {exerciseSets.map((set,index)=><div className={`logger-set ${set.warmup?'warmup':''} ${set.done?'done':''} ${index===currentIndex&&!set.done?'current':''}`} key={set.id} onTouchStart={event=>{rowSwipe.current=event.changedTouches[0].clientX}} onTouchEnd={event=>{event.stopPropagation();if(event.changedTouches[0].clientX-rowSwipe.current < -65)removeSet(set.id)}}>
        <span className="set-number">{set.warmup?'W':index+1}</span>
        <button onClick={()=>!exercise.timed&&openEditor(set,'weight')}><strong>{exercise.timed?'Timed':set.weight===0?'BW':set.weight}</strong><small>{exercise.timed?'exercise':'kg'}</small></button>
        <button onClick={()=>openEditor(set,'reps')}><strong>{set.reps}</strong><small>{exercise.timed?'sec':'reps'}</small></button>
        {set.best&&<span className="best-tag">Best yet</span>}
        <button className="set-check" onClick={()=>completeSet(set.id)}>{set.done&&<Icon name="check" size={22}/>}</button>
      </div>)}
      <button className="add-set" onClick={()=>setSets(current=>({...current,[exerciseIndex]:[...current[exerciseIndex],{id:Date.now(),weight:currentSet?.weight||0,reps:currentSet?.reps||8,done:false}]}))}><Icon name="plus" size={18}/>Add set</button>
    </section>
    <div className="exercise-tools"><button onClick={()=>setHelper('plate')}><Icon name="calculator" size={18}/>Plates</button><button onClick={()=>setHelper('options')}><Icon name="list" size={18}/>Options</button></div>
    {exercise.timed&&currentSet&&!currentSet.done&&<button className={`timed-control ${timedRunning?'running':''}`} onClick={()=>setTimedRunning(!timedRunning)}><Icon name={timedRunning?'check':'play'}/>{timedRunning?'Stop timer':`Start ${currentSet.reps} s timer`}</button>}
    {rest!==null&&<div className={`rest-dock ${rest===0?'ready':''}`}><div className="rest-ring" style={{'--rest-progress':`${rest/restTotal*360}deg`} as React.CSSProperties}><Icon name={rest===0?'check':'clock'} size={18}/></div><div><small>{rest===0?`TIME FOR SET ${currentIndex+1}`:'REST'}</small><strong>{formatTime(rest)}</strong></div><button onClick={()=>setRest(value=>Math.max(0,(value||0)-15))}>−15 s</button><button onClick={()=>setRest(value=>(value||0)+15)}>+15 s</button><button onClick={()=>setRest(null)}>Skip</button></div>}
    {rest!==null&&rest>0&&<div className="effort-chips"><span>Effort</span>{['Easy','Good','Hard','Max'].map(value=><button className={effort===value?'selected':''} onClick={()=>setEffort(value)} key={value}>{value}</button>)}</div>}
    <button className="finish-workout-link" onClick={()=>setStage('review')}>Finish workout</button>
    {undo&&<div className="undo-toast"><span>Set removed</span><button onClick={undoRemove}><Icon name="undo" size={16}/>Undo</button></div>}
    {editing&&<div className="sheet-layer" onClick={()=>setEditing(null)}><section className="stepper-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><span className="question-kicker">{editing.field==='weight'?'WEIGHT':'REPS'}</span>{editTyping?<label className="type-metric"><input autoFocus type="number" value={editValue} step={editing.field==='weight'?2.5:1} onChange={event=>setEditValue(Number(event.target.value))}/><span>{editing.field==='weight'?'kg':'reps'}</span></label>:<div className="large-stepper logger-stepper"><button onPointerDown={()=>startRepeat(editing.field==='weight'?-2.5:-1)} onPointerUp={stopRepeat} onPointerLeave={stopRepeat}><Icon name="minus" size={28}/></button><div><strong>{editValue}</strong><span>{editing.field==='weight'?'kg':'reps'}</span></div><button onPointerDown={()=>startRepeat(editing.field==='weight'?2.5:1)} onPointerUp={stopRepeat} onPointerLeave={stopRepeat}><Icon name="plus" size={28}/></button></div>}<div className="editor-links">{editing.field==='weight'&&<button onClick={()=>setEditValue(0)}>Use BW</button>}<button onClick={()=>setEditTyping(!editTyping)}>{editTyping?'Use stepper':'Type it'}</button></div><button className="primary" onClick={saveEdit}>Use this value</button></section></div>}
    {helper&&<div className="sheet-layer" onClick={()=>setHelper(null)}><section className="workout-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/>
      {helper==='overview'&&<><h2>Workout overview</h2><div className="overview-list">{exercises.map((item,index)=><button key={item.name} onClick={()=>{setExerciseIndex(index);setHelper(null)}}><span>{index+1}</span><p><strong>{item.name}</strong><small>{sets[index].filter(set=>set.done).length}/{sets[index].length} sets</small></p><Icon name="arrow" size={17}/></button>)}</div><button className="secondary" onClick={()=>setHelper('add')}><Icon name="plus" size={17}/>Add an exercise</button></>}
      {helper==='notes'&&<><h2>Riya’s notes</h2><p className="sheet-copy">Keep your ribs stacked and let the knees travel naturally. Stop with two good reps left.</p><button className="primary" onClick={()=>setHelper(null)}>Got it</button></>}
      {helper==='demo'&&<><h2>{exercise.name} demo</h2><div className="demo-area"><span><Icon name="play" size={30}/></span><p>0:42 · Technique guide</p></div><button className="primary" onClick={()=>setHelper(null)}>Back to sets</button></>}
      {helper==='plate'&&<><h2>Plate calculator</h2><label className="plate-target"><span>Target load</span><strong>{plateLoad} kg</strong></label><div className="bar-choice">{[20,15,10].map(value=><button className={barWeight===value?'selected':''} onClick={()=>setBarWeight(value)} key={value}>{value===10?'Custom':`${value} kg bar`}</button>)}</div><div className="plate-visual"><i/><b/><span>20</span><span>10</span><span>5</span><b/><i/></div><p className="plate-copy">{Math.max(0,(plateLoad-barWeight)/2)} kg per side</p><div className="plate-adjust"><button onClick={()=>setPlateLoad(value=>Math.max(barWeight,value-2.5))}>−2.5</button><button onClick={()=>setPlateLoad(value=>value+2.5)}>+2.5</button></div><button className="primary" onClick={()=>{if(currentSet){setSets(current=>({...current,[exerciseIndex]:current[exerciseIndex].map(set=>set.id===currentSet.id?{...set,weight:plateLoad}:set)}))}setHelper(null)}}>Use this load</button></>}
      {helper==='options'&&<><h2>Exercise options</h2><label className="toggle-row"><span><strong>Auto-start rest</strong><small>Start the timer after each set</small></span><button className={autoRest?'on':''} onClick={()=>setAutoRest(!autoRest)}><i/></button></label><button className="sheet-row" onClick={()=>setHelper('replace')}>Replace exercise<Icon name="arrow"/></button><button className="sheet-row danger-row" onClick={()=>setHelper(null)}>Remove exercise</button></>}
      {helper==='replace'&&<><h2>Replace exercise</h2><p className="sheet-copy">Choose a coach-approved alternative.</p>{['Goblet squat','Leg press','Hack squat'].map(item=><button className="sheet-row" key={item} onClick={()=>setHelper(null)}>{item}<Icon name="arrow"/></button>)}</>}
      {helper==='add'&&<><h2>Add an exercise</h2><p className="sheet-copy">Add extra work to today’s session.</p>{['Hip thrust','Seated calf raise','Hamstring curl'].map(item=><button className="sheet-row" key={item} onClick={()=>setHelper(null)}>{item}<Icon name="plus"/></button>)}</>}
    </section></div>}
  </main>
}

function Training({ onStartWorkout, hasDraft, previewState, onClearPreview, planToggle }: { onStartWorkout: () => void; hasDraft: boolean; previewState:PreviewState; onClearPreview:()=>void; planToggle?:ReactNode }) {
  const [mode, setMode] = useState<'Plan'|'History'>('Plan')
  const [selectedDay, setSelectedDay] = useState<string|null>(null)
  const [selectedExercise, setSelectedExercise] = useState<LoggerExercise|null>(null)
  const [selectedWorkout, setSelectedWorkout] = useState<string|null>(null)
  const planDays = [
    { title:'Day 1 — Upper', meta:'6 exercises · about 45 min', state:'done' },
    { title:'Day 2 — Lower', meta:'5 exercises · about 50 min', state:'done' },
    { title:'Day 3 — Full body', meta:'6 exercises · about 50 min', state:'next' },
    { title:'Day 4 — Conditioning', meta:'5 exercises · about 35 min', state:'later' },
  ]
  const history = [
    { week:'This week', items:[
      {date:'Friday, 7 June', day:'Day 2 — Lower', detail:'18 sets · 4,820 kg volume', effort:'Effort 8/10'},
      {date:'Monday, 3 June', day:'Day 1 — Upper', detail:'20 sets · 4,140 kg volume', effort:'Effort 7/10'},
    ]},
    { week:'27 May – 2 June', items:[
      {date:'Tuesday, 28 May', day:'Full body', detail:'16 sets · 3,760 kg volume', effort:'Effort 7/10'},
    ]},
  ]
  if(previewState==='loading')return <main className="content tab-page"><div className="state-heading-skeleton"/><div className="skeleton segment-skeleton"/>{[1,2,3,4].map(item=><div className="skeleton training-card-skeleton" key={item}/>)}</main>
  if(previewState==='empty')return <main className="content tab-page"><div className="page-heading"><div><small>Assigned by Riya</small><h1>Training</h1></div></div><div className="training-empty"><span className="list-icon"><Icon name="training"/></span><h2>Your plan comes next.</h2><p>Your training plan will appear here when it is assigned.</p></div></main>
  if(previewState==='error')return <main className="content tab-page"><div className="page-heading"><div><small>Assigned by Riya</small><h1>Training</h1></div></div><Card className="shared-error"><span className="list-icon"><Icon name="training"/></span><h1>Your plan couldn’t load.</h1><p>Your daily record is still available.</p><button className="primary" onClick={onClearPreview}>Try again</button></Card></main>
  if(selectedWorkout) return <main className="content training-detail">
    <div className="history-heading"><button onClick={()=>setSelectedWorkout(null)}><Icon name="arrow" size={19}/></button><div><small>WORKOUT SUMMARY</small><h1>{selectedWorkout}</h1></div></div>
    <Status/>
    <Card className="workout-history-summary"><span className="eyebrow">COMPLETED · 7 JUNE</span><h2>Day 2 — Lower</h2><div className="workout-stats"><div><strong>52:14</strong><span>Duration</span></div><div><strong>18</strong><span>Sets done</span></div><div><strong>4,820</strong><span>Volume · kg</span></div></div></Card>
    <SectionTitle>Exercises</SectionTitle>
    <div className="history-exercises">{loggerExercises.slice(0,5).map((exercise,index)=><div key={exercise.name}><span>{String(index+1).padStart(2,'0')}</span><p><strong>{exercise.name}</strong><small>{index===0?'4 of 4 sets':index===1?'3 of 3 sets':'3 sets completed'}</small></p><Icon name="check" size={17}/></div>)}</div>
    <Card className="effort-summary"><span>Session effort</span><strong>8 / 10</strong><small>Hard, with good form throughout</small></Card>
  </main>
  if(selectedDay) return <main className="content training-detail">
    <div className="history-heading"><button onClick={()=>setSelectedDay(null)}><Icon name="arrow" size={19}/></button><div><small>YOUR PLAN</small><h1>{selectedDay}</h1></div></div>
    <Card className="coach-day-note"><div className="coach-avatar-small">R</div><div><small>RIYA’S NOTE</small><p>Keep every rep controlled today. Leave two good reps in reserve and focus on strong positions.</p></div></Card>
    <SectionTitle>Exercises</SectionTitle>
    <div className="day-exercises">{loggerExercises.map((exercise,index)=><button key={exercise.name} onClick={()=>setSelectedExercise(exercise)}><span className="plan-num">{String(index+1).padStart(2,'0')}</span><span><strong>{exercise.name}</strong><small>{exercise.target}{index===0?' · 1 warm-up set':''}</small></span><Icon name="arrow" size={17}/></button>)}</div>
    <div className="training-sticky-footer"><button className="primary" onClick={onStartWorkout}>Start session</button></div>
    {selectedExercise&&<div className="sheet-layer" onClick={()=>setSelectedExercise(null)}><section className="exercise-detail-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><span className="eyebrow">EXERCISE DETAILS</span><h2>{selectedExercise.name}</h2><div className="exercise-detail-grid"><div><span>Sets × reps</span><strong>{selectedExercise.target.split(' · ')[0]}</strong></div><div><span>Load</span><strong>{selectedExercise.target.split(' · ')[1]||'Bodyweight'}</strong></div><div><span>Rest</span><strong>{selectedExercise.rest} sec</strong></div><div><span>Tempo</span><strong>3–1–1</strong></div></div><Card className="sheet-note"><small>RIYA’S NOTES</small><p>Brace before every rep. Move smoothly and stop if your position changes.</p></Card><div className="demo-area"><span><Icon name="play" size={30}/></span><p>0:42 · Technique guide</p></div><p className="last-time">Last time: {selectedExercise.last}</p><button className="primary" onClick={()=>setSelectedExercise(null)}>Done</button></section></div>}
  </main>
  return <main className="content tab-page">
    <div className="page-heading"><div><small>Assigned by Riya</small><h1>Training</h1></div><span className="status coach-status"><Icon name="check" size={13}/>Coach assigned</span></div>
    {planToggle}
    <div className="segmented">{(['Plan','History'] as const).map(x=><button className={mode===x?'active':''} onClick={()=>setMode(x)} key={x}>{x}</button>)}</div>
    {mode === 'Plan' ? <>
      {hasDraft && <button className="workout-resume-banner" onClick={onStartWorkout}><span className="list-icon"><Icon name="clock"/></span><span><small>YOUR SESSION IS STILL HERE</small><strong>Day 3 — Lower · 2 exercises started</strong></span><Icon name="arrow"/></button>}
      <div className="plan-day-list">{planDays.map((day,index)=><Card className="plan-day-card" key={day.title}><button className="plan-day-main" onClick={()=>setSelectedDay(day.title)}><span className={`plan-num ${day.state}`}>{day.state==='done'?<Icon name="check" size={17}/>:index+1}</span><span><strong>{day.title}</strong><small>{day.meta}</small>{day.state==='next'&&<b className="up-next-label">Up next</b>}</span><Icon name="arrow" size={17}/></button><div className="plan-day-action">{day.state==='done'?<span><Icon name="check" size={13}/>Logged this week</span>:day.state==='next'?<button onClick={onStartWorkout}>Start</button>:<span>Later this week</span>}</div></Card>)}</div>
    </> : <div className="workout-history">{history.map(group=><section key={group.week}><small>{group.week}</small>{group.items.map(item=><button key={item.date} onClick={()=>setSelectedWorkout(item.day)}><span><small>{item.date}</small><strong>{item.day}</strong><i>{item.detail}</i></span><span><b>{item.effort}</b><Icon name="arrow" size={17}/></span></button>)}</section>)}</div>}
  </main>
}

function Nutrition() {
  const [expanded,setExpanded] = useState<string|null>(null)
  const meals = [
    {name:'Breakfast',food:'Greek yogurt bowl',kcal:'480',p:'35',c:'52',f:'14',items:['Greek yogurt · 250 g','Blueberries · 100 g','Granola · 45 g','Honey · 1 tsp']},
    {name:'Lunch',food:'Chicken, rice and greens',kcal:'620',p:'48',c:'67',f:'17',items:['Chicken breast · 160 g','Basmati rice · 180 g cooked','Mixed greens · 2 cups','Olive oil · 1 tsp']},
    {name:'Snack',food:'Protein shake and banana',kcal:'280',p:'29',c:'34',f:'4',items:['Whey protein · 1 scoop','Banana · 1 medium','Almond milk · 250 ml']},
    {name:'Dinner',food:'Salmon with roasted potatoes',kcal:'700',p:'48',c:'72',f:'24',items:['Salmon fillet · 180 g','Roasted potatoes · 260 g','Green beans · 120 g']},
  ]
  return <main className="content tab-page">
    <div className="page-heading"><div><small>FRIDAY’S PLAN</small><h1>Nutrition</h1></div><Status/></div>
    <>
      <Card className="nutrition-hero"><div className="cal-ring"><span><b>2,100</b><small>kcal</small></span></div><div className="nutrition-target"><span>Daily target</span><h2>High protein</h2><div className="target-stats"><span><b>160 g</b>Protein</span><span><b>225 g</b>Carbs</span><span><b>65 g</b>Fats</span></div></div></Card>
      <SectionTitle>Your meals</SectionTitle>
      <div className="meal-list">{meals.map(meal=><Card className={`meal ${expanded===meal.name?'expanded':''}`} key={meal.name}><button className="meal-button" onClick={()=>setExpanded(expanded===meal.name?null:meal.name)}><div className="meal-top"><div><small>{meal.name}</small><h3>{meal.food}</h3></div><strong>{meal.kcal} <small>kcal</small></strong></div><div className="macros"><span>P <b>{meal.p}g</b></span><span>C <b>{meal.c}g</b></span><span>F <b>{meal.f}g</b></span><Icon name="arrow" size={17}/></div></button>{expanded===meal.name&&<div className="meal-items">{meal.items.map(item=><div key={item}><span>{item.split(' · ')[0]}</span><strong>{item.split(' · ')[1]}</strong></div>)}</div>}</Card>)}</div>
      <div className="daily-total"><span>Daily total</span><strong>2,080 kcal · 160 g protein</strong></div>
      <SectionTitle>Supplements</SectionTitle>
      <Card className="supplement-list">{[['Creatine','5 g','With breakfast'],['Vitamin D3','1 capsule','With lunch'],['Magnesium','300 mg','Before bed']].map(item=><div key={item[0]}><span><strong>{item[0]}</strong><small>{item[2]}</small></span><b>{item[1]}</b></div>)}</Card>
      <SectionTitle>Coach notes</SectionTitle>
      <Card className="nutrition-note"><div className="coach-avatar-small">R</div><p>Keep meals simple this week. Aim to include a protein source each time you eat, and drink water with every meal.</p></Card>
    </>
  </main>
}

type FeedbackAnswers = Record<string,string>

const feedbackSteps = [
  { title:'Weekly overview', questions:['How are you feeling overall this week?','What were your wins this week?'] },
  { title:'Nutrition', questions:['Did you stick to your nutrition plan?','How was your digestion?','Are you enjoying your meals?','How were your hunger levels?','Any nutrition questions?'] },
  { title:'Training', questions:['Are you progressing in your training?','Are you enjoying your training?','Did you miss any sessions?','Any joint pain?','Average daily step count?','Any training questions?'] },
  { title:'Wellbeing', questions:['Any recovery issues?','Average daily water intake (litres)?','Stress level this week (1–10).'] },
  { title:'Feedback', questions:['How has your overall experience been?','Anything else you want to share?'] },
]

const yesNoQuestions = new Set([
  'Did you stick to your nutrition plan?','Are you enjoying your meals?','Are you progressing in your training?',
  'Are you enjoying your training?','Did you miss any sessions?','Any joint pain?','Any recovery issues?',
])

function SubpageHeading({ kicker, title, onBack }: { kicker:string; title:string; onBack:()=>void }) {
  return <div className="history-heading"><button onClick={onBack}><Icon name="arrow" size={19}/></button><div><small>{kicker}</small><h1>{title}</h1></div></div>
}

function WeeklyFeedback({ onClose }: { onClose:()=>void }) {
  const [stage,setStage]=useState<'list'|'flow'|'review'|'sent'>('list')
  const [step,setStep]=useState(0)
  const [answers,setAnswers]=useState<FeedbackAnswers>({})
  const [leaveOpen,setLeaveOpen]=useState(false)
  const questionKey=(question:string)=>question.toLowerCase().replace(/[^a-z0-9]+/g,'-')
  const update=(question:string,value:string)=>setAnswers(current=>({...current,[questionKey(question)]:value}))
  const start=()=>{setStage('flow');setStep(0)}
  if(stage==='sent')return <main className="content feedback-sent"><div className="completion-mark arrive"><Icon name="check" size={32}/></div><span className="eyebrow">WEEKLY FEEDBACK</span><h1>Sent to Riya</h1><p>Your reflections are with your coach. You can return to them any time.</p><Card className="sent-card"><small>9–15 JUNE</small><strong>Weekly feedback sent</strong><span>Today · just now</span></Card><button className="primary" onClick={onClose}>Back to You</button></main>
  if(stage==='review')return <main className="content feedback-review">
    <SubpageHeading kicker="ONE LAST LOOK" title="Review feedback" onBack={()=>setStage('flow')}/>
    {feedbackSteps.map((group,index)=><section className="feedback-review-group" key={group.title}><div><small>STEP {index+1}</small><strong>{group.title}</strong><button onClick={()=>{setStep(index);setStage('flow')}}>Edit</button></div><Card>{group.questions.map(question=><div key={question}><span>{question}</span><p>{answers[questionKey(question)]||'No answer yet'}</p></div>)}</Card></section>)}
    <button className="primary send-feedback" onClick={()=>setStage('sent')}>Send to coach</button>
  </main>
  if(stage==='flow'){
    const current=feedbackSteps[step]
    return <main className="content feedback-flow">
      <div className="feedback-flow-top"><button onClick={()=>setLeaveOpen(true)}><Icon name="close" size={20}/></button><div><span>Step {step+1} of 5</span><strong>{current.title}</strong></div><b>{Math.round((step+1)/5*100)}%</b></div>
      <div className="feedback-progress"><span style={{width:`${(step+1)/5*100}%`}}/></div>
      <div className="feedback-intro"><span className="eyebrow">WEEKLY FEEDBACK</span><h1>{current.title}</h1><p>Take your time. A few honest words are enough.</p></div>
      <div className="feedback-questions">{current.questions.map(question=><div className="feedback-question" key={question}><label>{question}</label>{yesNoQuestions.has(question)?<div className="answer-chips">{['Yes','No'].map(value=><button className={answers[questionKey(question)]===value?'selected':''} onClick={()=>update(question,value)} key={value}>{value}{answers[questionKey(question)]===value&&<Icon name="check" size={15}/>}</button>)}</div>:question.includes('Stress level')?<div className="number-chips">{[1,2,3,4,5,6,7,8,9,10].map(value=><button className={answers[questionKey(question)]===String(value)?'selected':''} onClick={()=>update(question,String(value))} key={value}>{value}</button>)}</div>:<textarea value={answers[questionKey(question)]||''} onChange={event=>update(question,event.target.value)} placeholder="Write your answer…"/>}</div>)}</div>
      <footer className="feedback-footer"><button onClick={()=>step===0?setLeaveOpen(true):setStep(step-1)}>Back</button><button className="primary" onClick={()=>step===4?setStage('review'):setStep(step+1)}>{step===4?'Review answers':'Continue'}</button></footer>
      {leaveOpen&&<div className="sheet-layer" onClick={()=>setLeaveOpen(false)}><section className="leave-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><h2>Leave weekly feedback?</h2><p>Your answers can stay here until you are ready.</p><button className="primary" onClick={()=>{setLeaveOpen(false);setStage('list')}}>Keep draft</button><button className="discard-draft" onClick={()=>{setAnswers({});setLeaveOpen(false);setStage('list')}}>Discard draft</button></section></div>}
    </main>
  }
  return <main className="content profile-subpage">
    <SubpageHeading kicker="COACHING" title="Weekly feedback" onBack={onClose}/>
    <p className="subpage-copy">A private weekly reflection shared with Riya.</p>
    <button className="primary start-feedback" onClick={start}>{Object.keys(answers).length?'Continue this week’s feedback':'Start this week’s feedback'}</button>
    <SectionTitle>Past weeks</SectionTitle>
    <div className="feedback-weeks">{[['9–15 June','Draft'],['2–8 June','Sent'],['26 May–1 June','Sent'],['19–25 May','Sent']].map(([date,status],index)=><button key={date} onClick={()=>index===0&&start()}><span className={status==='Sent'?'sent':''}><Icon name={status==='Sent'?'check':'clock'} size={16}/></span><p><strong>{date}</strong><small>{status==='Sent'?'Shared with Riya':`${Object.keys(answers).length||3} answers saved`}</small></p><b>{status}</b><Icon name="arrow" size={17}/></button>)}</div>
  </main>
}

const measurementNames=['Waist','Chest','Hips','Arms','Thighs']

function Measurements({ onClose }: { onClose:()=>void }) {
  const [range,setRange]=useState<'Daily'|'Weekly'|'Monthly'>('Weekly')
  const [selectedPoint,setSelectedPoint]=useState(6)
  const [sheetOpen,setSheetOpen]=useState(false)
  const [values,setValues]=useState<Record<string,number>>({Waist:78.4,Chest:92.1,Hips:99.3,Arms:30.8,Thighs:57.6})
  const chartData={
    Daily:{weights:[72.9,72.8,72.7,72.8,72.6,72.5,72.4],labels:['8 Jun','9','10','11','12','13','Today']},
    Weekly:{weights:[74.1,73.8,73.6,73.4,73.0,72.7,72.4],labels:['3 May','10','17','24','31','7 Jun','Today']},
    Monthly:{weights:[76.2,75.7,75.0,74.3,73.7,73.0,72.4],labels:['Dec','Jan','Feb','Mar','Apr','May','Jun']},
  }
  const {weights,labels}=chartData[range]
  const maxWeight=Math.max(...weights),minWeight=Math.min(...weights),spread=Math.max(.1,maxWeight-minWeight)
  const points=weights.map((value,index)=>({x:24+index*48,y:28+((maxWeight-value)/spread)*92,value}))
  const adjust=(name:string,amount:number)=>setValues(current=>({...current,[name]:Number((current[name]+amount).toFixed(1))}))
  return <main className="content profile-subpage measurements-page">
    <SubpageHeading kicker="PROGRESS" title="Measurements" onBack={onClose}/>
    <div className="segmented measurement-segment">{(['Daily','Weekly','Monthly'] as const).map(item=><button className={range===item?'active':''} onClick={()=>{setRange(item);setSelectedPoint(6)}} key={item}>{item}</button>)}</div>
    <Card className="weight-chart"><div className="chart-heading"><span><small>MORNING WEIGHT</small><strong>{weights[selectedPoint]} kg</strong></span><b>{range}</b></div><svg viewBox="0 0 336 150" role="img" aria-label="Morning weight trend"><path className="chart-grid-line" d="M20 30H320M20 75H320M20 120H320"/><path className="weight-line" d={points.map((point,index)=>`${index?'L':'M'}${point.x} ${point.y}`).join(' ')}/>{points.map((point,index)=><circle className={index===points.length-1?'latest':''} cx={point.x} cy={point.y} r={index===selectedPoint?7:5} onClick={()=>setSelectedPoint(index)} key={index}/>)}</svg><div className="chart-labels">{labels.map(label=><span key={label}>{label}</span>)}</div></Card>
    <div className="measurement-heading"><SectionTitle>Latest measurements</SectionTitle><button onClick={()=>setSheetOpen(true)}>Add measurements</button></div>
    <div className="measurement-grid">{measurementNames.map((name,index)=><Card key={name}><span>{name}</span><strong>{values[name]} <small>cm</small></strong><b>{index===1?'↑ +0.2':`↓ −0.${index+1}`} cm</b></Card>)}</div>
    <SectionTitle>History</SectionTitle>
    <div className="measurement-history">{[['14 June 2025','5 measurements'],['7 June 2025','5 measurements'],['31 May 2025','4 measurements']].map(item=><button key={item[0]}><span><strong>{item[0]}</strong><small>{item[1]}</small></span><Icon name="arrow" size={17}/></button>)}</div>
    {sheetOpen&&<div className="sheet-layer" onClick={()=>setSheetOpen(false)}><section className="measurement-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><h2>Add measurements</h2><p>Friday, 14 June</p><div>{measurementNames.map(name=><div className="measurement-stepper" key={name}><span>{name}</span><button onClick={()=>adjust(name,-.1)} aria-label={`Decrease ${name}`}><Icon name="minus" size={18}/></button><strong>{values[name]} <small>cm</small></strong><button onClick={()=>adjust(name,.1)} aria-label={`Increase ${name}`}><Icon name="plus" size={18}/></button></div>)}</div><button className="primary" onClick={()=>setSheetOpen(false)}>Save measurements</button></section></div>}
  </main>
}

function PoseGuide() {
  return <span className="pose-guide"><i/><b/><em/><em/></span>
}

function ProgressPhotos({ onClose }: { onClose:()=>void }) {
  const [capture,setCapture]=useState<string|null>(null)
  const [captureStage,setCaptureStage]=useState<'choose'|'preview'|'uploading'|'uploaded'>('choose')
  const [viewer,setViewer]=useState(false)
  const [viewerDate,setViewerDate]=useState(1)
  const [compare,setCompare]=useState(false)
  const [compareAt,setCompareAt]=useState(52)
  const swipeStart=useRef(0)
  const slots=[{name:'Front',filled:true},{name:'Side left',filled:true},{name:'Side right',filled:false},{name:'Back',filled:false}]
  const openCapture=(name:string)=>{setCapture(name);setCaptureStage('choose')}
  const choosePhoto=()=>setCaptureStage('preview')
  if(viewer)return <main className="photo-viewer" onTouchStart={event=>{swipeStart.current=event.changedTouches[0].clientX}} onTouchEnd={event=>{const distance=event.changedTouches[0].clientX-swipeStart.current;if(Math.abs(distance)>60)setViewerDate(current=>Math.max(0,Math.min(1,current+(distance<0?1:-1))))}}>
    <header><button onClick={()=>setViewer(false)}><Icon name="close"/></button><div><strong>Progress photos</strong><span>{viewerDate===0?'31 May 2025':'14 June 2025'}</span></div><button onClick={()=>setCompare(!compare)}>{compare?'Single':'Compare'}</button></header>
    <div className="viewer-image"><img src="/progress-photo.png" alt="Side progress pose"/>{compare&&<div className="compare-image" style={{width:`${compareAt}%`}}><img src="/progress-photo.png" alt="Earlier side progress pose"/></div>}{compare&&<span className="compare-handle" style={{left:`${compareAt}%`}}/>}</div>
    {compare?<div className="compare-controls"><span>31 May</span><input aria-label="Before and after comparison" type="range" min="10" max="90" value={compareAt} onChange={event=>setCompareAt(Number(event.target.value))}/><span>14 June</span></div>:<div className="viewer-dates"><button onClick={()=>setViewerDate(0)}><Icon name="arrow"/></button><span>{viewerDate+1} of 2 · Swipe between dates</span><button onClick={()=>setViewerDate(1)}><Icon name="arrow"/></button></div>}
  </main>
  return <main className="content profile-subpage photos-page">
    <SubpageHeading kicker="PROGRESS" title="Progress photos" onBack={onClose}/>
    <p className="subpage-copy">Private to you and Riya. Use the guides for consistent photos.</p>
    <div className="photo-date"><span>14 June 2025</span><button onClick={()=>setViewer(true)}>View history</button></div>
    <div className="photo-grid">{slots.map(slot=><button className={slot.filled?'filled':''} key={slot.name} onClick={()=>slot.filled?setViewer(true):openCapture(slot.name)}>{slot.filled?<><img src="/progress-photo.png" alt={`${slot.name} progress pose`}/><span>{slot.name}<small>14 Jun</small></span></>:<><PoseGuide/><span className="camera-disc"><Icon name="camera" size={19}/></span><strong>{slot.name}</strong><small>Add photo</small></>}</button>)}</div>
    <Card className="photo-tip"><Icon name="sun" size={19}/><p><strong>For a clearer comparison</strong><span>Use the same lighting, distance and relaxed pose each time.</span></p></Card>
    {capture&&<div className="sheet-layer" onClick={()=>setCapture(null)}><section className="capture-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><h2>{capture}</h2>{captureStage==='choose'?<><div className="capture-guide"><PoseGuide/><span>Align your full body with the guide</span></div><button className="primary" onClick={choosePhoto}><Icon name="camera" size={18}/>Take photo</button><button className="secondary" onClick={choosePhoto}>Choose from library</button></>:<><div className="capture-preview"><img src="/progress-photo.png" alt={`${capture} preview`}/><PoseGuide/>{captureStage==='uploading'&&<div className="upload-progress"><span/><b>Uploading… 74%</b></div>}{captureStage==='uploaded'&&<div className="uploaded-mark"><Icon name="check" size={24}/><b>Uploaded</b></div>}</div>{captureStage==='preview'&&<><button className="primary" onClick={()=>{setCaptureStage('uploading');window.setTimeout(()=>setCaptureStage('uploaded'),700)}}>Use this photo</button><button className="retake" onClick={()=>setCaptureStage('choose')}>Retake</button></>}{captureStage==='uploading'&&<button className="secondary" disabled>Uploading</button>}{captureStage==='uploaded'&&<button className="primary" onClick={()=>setCapture(null)}>Done</button>}</>}</section></div>}
  </main>
}

type AssessmentQuestion = { label:string; kind:'text'|'chips'|'stepper'|'scale'; options?:string[]; unit?:string }
const assessmentSections = [
  'Your Basic Details','Body Measurements','Your Goals','Lifestyle Commitment','Training History',
  'Your Nutrition History','Health & Medical Background','Daily Activity & Habits','Sleep & Recovery','Stress & Gut Health',
]
const assessmentQuestions: Record<number,AssessmentQuestion[]> = {
  0:[
    {label:'What is your full name?',kind:'text'},{label:'What is your date of birth?',kind:'text'},
    {label:'How do you identify?',kind:'chips',options:['Woman','Man','Non-binary','Prefer not to say']},{label:'What is your occupation?',kind:'text'},
  ],
  2:[
    {label:'What is your primary goal?',kind:'chips',options:['Fat loss','Build muscle','Performance','Consistency']},
    {label:'Why is this goal important to you?',kind:'text'},{label:'How many workout days fit your week?',kind:'stepper',unit:'days'},
    {label:'How ready do you feel to begin?',kind:'scale'},
  ],
}
const sampleAssessmentQuestions: AssessmentQuestion[][] = [
  [],
  [{label:'What is your current weight?',kind:'stepper',unit:'kg'},{label:'What is your waist measurement?',kind:'stepper',unit:'cm'},{label:'Anything we should know about recent changes?',kind:'text'}],
  [],
  [{label:'How many hours can you commit each week?',kind:'stepper',unit:'hours'},{label:'Where will you usually train?',kind:'chips',options:['Gym','Home','Outdoors','A mix']},{label:'What could make consistency difficult?',kind:'text'}],
  [{label:'How long have you trained consistently?',kind:'chips',options:['New to training','Under 1 year','1–3 years','3+ years']},{label:'Which training styles do you enjoy?',kind:'text'},{label:'How confident are you with strength training?',kind:'scale'}],
  [{label:'Have you followed a nutrition plan before?',kind:'chips',options:['Yes','No']},{label:'Describe a typical day of eating.',kind:'text'},{label:'How many meals suit you each day?',kind:'stepper',unit:'meals'}],
  [{label:'Do you have any current injuries?',kind:'chips',options:['Yes','No']},{label:'List medical conditions or medications.',kind:'text'},{label:'Is your doctor happy for you to exercise?',kind:'chips',options:['Yes','No','Not sure']}],
  [{label:'What is your average daily step count?',kind:'stepper',unit:'steps'},{label:'How active is your workday?',kind:'chips',options:['Mostly seated','Mixed','Mostly active']},{label:'What movement do you enjoy outside training?',kind:'text'}],
  [{label:'How many hours do you usually sleep?',kind:'stepper',unit:'hours'},{label:'How would you rate your sleep quality?',kind:'scale'},{label:'What affects your recovery most?',kind:'text'}],
  [{label:'How high is your usual stress?',kind:'scale'},{label:'How is your digestion most days?',kind:'chips',options:['Comfortable','Variable','Often uncomfortable']},{label:'Anything else your coach should understand?',kind:'text'}],
]

function Assessment({ onClose }: { onClose:()=>void }) {
  const [section,setSection]=useState<number|null>(null)
  const [answers,setAnswers]=useState<Record<string,string>>({'0-0':'Asha Rao','0-1':'12 March 1992','0-2':'Woman','2-0':'Fat loss'})
  const [dirty,setDirty]=useState(false)
  const [leaveOpen,setLeaveOpen]=useState(false)
  const [summary,setSummary]=useState(false)
  const [stepValues,setStepValues]=useState<Record<string,number>>({})
  const completed=new Set([0,1,2,3])
  const questions=section===null?[]:(assessmentQuestions[section]||sampleAssessmentQuestions[section])
  const saveAnswer=(index:number,value:string)=>{if(section===null)return;setAnswers(current=>({...current,[`${section}-${index}`]:value}));setDirty(true)}
  const requestBack=()=>dirty?setLeaveOpen(true):setSection(null)
  if(summary)return <main className="assessment-full assessment-summary"><SubpageHeading kicker="YOUR ANSWERS" title="Assessment summary" onBack={()=>setSummary(false)}/>{assessmentSections.map((title,index)=><section key={title}><div><span>{String(index+1).padStart(2,'0')}</span><strong>{title}</strong><button onClick={()=>{setSection(index);setSummary(false)}}>Edit</button></div><Card>{(assessmentQuestions[index]||sampleAssessmentQuestions[index]).map((question,qIndex)=><p key={question.label}><span>{question.label}</span><strong>{answers[`${index}-${qIndex}`]||'Not answered'}</strong></p>)}</Card></section>)}</main>
  if(section!==null)return <main className="assessment-full assessment-section">
    <div className="assessment-section-head"><button onClick={requestBack}><Icon name="arrow" size={19}/></button><div><span>Section {section+1} of 10</span><strong>{assessmentSections[section]}</strong></div><b>{Math.round((section+1)/10*100)}%</b></div>
    <div className="feedback-progress"><span style={{width:`${(section+1)/10*100}%`}}/></div>
    <div className="assessment-copy"><span className="eyebrow">COACHING ASSESSMENT</span><h1>{assessmentSections[section]}</h1><p>Your answers help Riya shape a plan around your life.</p></div>
    <div className="assessment-fields">{questions.map((question,index)=>{const key=`${section}-${index}`;const value=answers[key]||'';const numeric=stepValues[key]??(question.unit==='steps'?7000:question.unit==='kg'?72:question.unit==='cm'?80:3);return <div key={question.label}><label>{question.label}</label>{question.kind==='text'?<textarea value={value} onChange={event=>saveAnswer(index,event.target.value)} placeholder="Type your answer…"/>:question.kind==='chips'?<div className="assessment-chips">{question.options?.map(option=><button className={value===option?'selected':''} onClick={()=>saveAnswer(index,option)} key={option}>{option}{value===option&&<Icon name="check" size={14}/>}</button>)}</div>:question.kind==='scale'?<div className="assessment-scale">{[1,2,3,4,5,6,7,8,9,10].map(number=><button className={value===String(number)?'selected':''} onClick={()=>saveAnswer(index,String(number))} key={number}>{number}</button>)}</div>:<div className="assessment-stepper"><button onClick={()=>{const next=Math.max(0,numeric-(question.unit==='steps'?500:.5));setStepValues(current=>({...current,[key]:next}));saveAnswer(index,`${next} ${question.unit}`)}}><Icon name="minus"/></button><strong>{numeric.toLocaleString()} <small>{question.unit}</small></strong><button onClick={()=>{const next=numeric+(question.unit==='steps'?500:.5);setStepValues(current=>({...current,[key]:next}));saveAnswer(index,`${next} ${question.unit}`)}}><Icon name="plus"/></button></div>}</div>})}</div>
    <footer className="assessment-footer"><button onClick={requestBack}>Back</button><button className="primary" onClick={()=>{setDirty(false);if(section<9)setSection(section+1);else setSummary(true)}}>{section===9?'Review answers':'Save and continue'}</button></footer>
    {leaveOpen&&<div className="sheet-layer" onClick={()=>setLeaveOpen(false)}><section className="leave-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><h2>Keep your answers?</h2><p>Save this section as a draft, or discard your latest changes.</p><button className="primary" onClick={()=>{setDirty(false);setLeaveOpen(false);setSection(null)}}>Keep answers</button><button className="discard-draft" onClick={()=>{setDirty(false);setLeaveOpen(false);setSection(null)}}>Discard changes</button></section></div>}
  </main>
  return <main className="assessment-full assessment-overview"><SubpageHeading kicker="A FULLER PICTURE OF YOU" title="Coaching assessment" onBack={onClose}/><Card className="assessment-progress-card"><div><span>YOUR PROGRESS</span><strong>4 of 10</strong></div><i><span/></i><p>You can complete this a section at a time.</p></Card><div className="assessment-section-list">{assessmentSections.map((title,index)=><button key={title} onClick={()=>setSection(index)}><span className={completed.has(index)?'complete':''}>{completed.has(index)?<Icon name="check" size={16}/>:index+1}</span><p><strong>{title}</strong><small>{completed.has(index)?'Completed':'Not completed'}</small></p><Icon name="arrow" size={17}/></button>)}</div><button className="secondary assessment-summary-link" onClick={()=>setSummary(true)}>View answer summary</button></main>
}

type ProfileDetails = Record<string,string>

function ProfileScreen({ onClose, onAssessment, onSignOut }: { onClose:()=>void; onAssessment:()=>void; onSignOut:()=>void }) {
  const [details,setDetails]=useState<ProfileDetails>({Fullname:'Asha Rao',Email:'asha.rao@example.com',Phone:'+91 98765 43210',Goal:'Fat loss',Workoutdaysperweek:'4 days',Injuries:'Previous right knee pain',Medicalconditions:'None',Foodallergies:'Peanuts'})
  const [editing,setEditing]=useState<{label:string;key:string}|null>(null)
  const [value,setValue]=useState('')
  const [signOut,setSignOut]=useState(false)
  const groups=[['Basic details',['Full name','Email','Phone']],['Assessment',['Goal','Workout days per week','Injuries','Medical conditions','Food allergies']]] as const
  const keyFor=(label:string)=>label.replaceAll(' ','')
  const openEdit=(label:string)=>{const key=keyFor(label);setEditing({label,key});setValue(details[key]||'')}
  return <main className="content profile-subpage"><SubpageHeading kicker="ACCOUNT" title="Profile" onBack={onClose}/>{groups.map(([title,rows])=><section className="profile-edit-group" key={title}><small className="group-label">{title}</small><div>{rows.map(label=><button key={label} onClick={()=>openEdit(label)}><span><strong>{label}</strong><small>{details[keyFor(label)]}</small></span><Icon name="arrow" size={17}/></button>)}</div>{title==='Assessment'&&<button className="open-assessment" onClick={onAssessment}><Icon name="clipboard" size={18}/><span><strong>Coaching assessment</strong><small>4 of 10 sections completed</small></span><Icon name="arrow" size={17}/></button>}</section>)}<button className="sign-out-button" onClick={()=>setSignOut(true)}>Sign out</button>
    {editing&&<div className="sheet-layer" onClick={()=>setEditing(null)}><section className="edit-profile-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><h2>Edit {editing.label.toLowerCase()}</h2><label><span>{editing.label}</span><input autoFocus value={value} onChange={event=>setValue(event.target.value)}/></label><button className="primary" onClick={()=>{setDetails(current=>({...current,[editing.key]:value}));setEditing(null)}}>Save</button></section></div>}
    {signOut&&<div className="sheet-layer" onClick={()=>setSignOut(false)}><section className="leave-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><h2>Sign out?</h2><p>Your saved drafts will stay on this device.</p><button className="primary" onClick={onSignOut}>Sign out</button><button className="discard-draft" onClick={()=>setSignOut(false)}>Cancel</button></section></div>}
  </main>
}

function SettingsScreen({ onClose, theme, setTheme }: { onClose:()=>void; theme:'light'|'dark'; setTheme:(theme:'light'|'dark')=>void }) {
  const [daily,setDaily]=useState(true)
  const [weekly,setWeekly]=useState(false)
  const [dailyTime,setDailyTime]=useState('8:00 pm')
  const [weeklyTime,setWeeklyTime]=useState('Sunday · 6:00 pm')
  const [permission,setPermission]=useState(false)
  const [appearance,setAppearance]=useState<'Light'|'Dark'|'Match device'>(theme==='dark'?'Dark':'Light')
  const chooseAppearance=(choice:'Light'|'Dark'|'Match device')=>{setAppearance(choice);setTheme(choice==='Match device'?(window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):choice.toLowerCase() as 'light'|'dark')}
  const toggleReminder=(kind:'daily'|'weekly')=>{const enabled=kind==='daily'?daily:weekly;if(!enabled){setPermission(true)}else kind==='daily'?setDaily(false):setWeekly(false)}
  const grant=()=>{setDaily(true);setWeekly(true);setPermission(false)}
  return <main className="content profile-subpage settings-page"><SubpageHeading kicker="ACCOUNT" title="Settings" onBack={onClose}/>
    <SectionTitle>Reminders</SectionTitle><Card className="settings-card">{[{name:'Daily check-in reminder',on:daily,time:dailyTime,kind:'daily' as const},{name:'Weekly check-in reminder',on:weekly,time:weeklyTime,kind:'weekly' as const}].map(item=><div className="reminder-row" key={item.name}><div><strong>{item.name}</strong><small>{item.on?item.time:'Off'}</small><span>{item.on?'Scheduled on this device':'Not scheduled'}</span></div><button className={`settings-toggle ${item.on?'on':''}`} onClick={()=>toggleReminder(item.kind)} aria-label={`Toggle ${item.name}`}><i/></button>{item.on&&<button className="change-time" onClick={()=>item.kind==='daily'?setDailyTime(dailyTime==='8:00 pm'?'7:30 am':'8:00 pm'):setWeeklyTime(weeklyTime.startsWith('Sunday')?'Saturday · 10:00 am':'Sunday · 6:00 pm')}>Change time</button>}</div>)}</Card>
    <SectionTitle>Appearance</SectionTitle><div className="segmented appearance-segment">{(['Light','Dark','Match device'] as const).map(choice=><button className={appearance===choice?'active':''} onClick={()=>chooseAppearance(choice)} key={choice}>{choice}</button>)}</div>
    <p className="version">Dawnage · Version 1.4.2</p>
    {permission&&<div className="sheet-layer" onClick={()=>setPermission(false)}><section className="leave-sheet permission-sheet" onClick={event=>event.stopPropagation()}><div className="grabber"/><span className="permission-icon"><Icon name="bell" size={24}/></span><h2>Turn on reminders?</h2><p>Allow Dawnage to keep your daily and weekly check-ins on track.</p><button className="primary" onClick={grant}>Turn on reminders</button><button className="discard-draft" onClick={()=>setPermission(false)}>Not now</button></section></div>}
  </main>
}

function You({ theme, setTheme, onAssessment, onSignOut }: { theme:'light'|'dark'; setTheme:(theme:'light'|'dark')=>void; onAssessment:()=>void; onSignOut:()=>void }) {
  const [screen,setScreen]=useState<'root'|'feedback'|'measurements'|'photos'|'profile'|'settings'>('root')
  const groups = [
    ['Coaching',[['clipboard','Weekly feedback','Reflect on your week']]],
    ['Progress',[['chart','Measurements','Body measurements and trends'],['camera','Progress photos','Front, side and back']]],
    ['Account',[['user','Profile','Personal details'],['bell','Settings','Reminders and theme']]],
  ] as const
  if(screen==='feedback')return <WeeklyFeedback onClose={()=>setScreen('root')}/>
  if(screen==='measurements')return <Measurements onClose={()=>setScreen('root')}/>
  if(screen==='photos')return <ProgressPhotos onClose={()=>setScreen('root')}/>
  if(screen==='profile')return <ProfileScreen onClose={()=>setScreen('root')} onAssessment={onAssessment} onSignOut={onSignOut}/>
  if(screen==='settings')return <SettingsScreen onClose={()=>setScreen('root')} theme={theme} setTheme={setTheme}/>
  const open=(title:string)=>{if(title==='Weekly feedback')setScreen('feedback');if(title==='Measurements')setScreen('measurements');if(title==='Progress photos')setScreen('photos');if(title==='Profile')setScreen('profile');if(title==='Settings')setScreen('settings')}
  return <main className="content tab-page profile-page">
    <div className="profile-hero"><div className="large-avatar">A</div><h1>Asha Rao</h1><p>Day 12 of your program</p><span className="status coach-status"><Icon name="check" size={13}/>Coach assigned</span></div>
    {groups.map(([label,rows])=><div className="profile-group" key={label}><small className="group-label">{label}</small><div className="list-group">{rows.map(([icon,title,sub])=><button key={title} onClick={()=>open(title)}><span className="list-icon"><Icon name={icon as IconName}/></span><span><strong>{title}</strong><small>{sub}</small></span><Icon name="arrow"/></button>)}</div></div>)}
    <button className="secondary">Sign out</button>
    <p className="version">Dawnage · Version 1.4.2</p>
  </main>
}

type RunNumber = 1|2
type RunSlot = { week:number; number:RunNumber; day:'Tuesday'|'Thursday'; date:Date }
type RunLog = { date:string; distance:number; seconds:number; hr?:number; effort:number; pain?:{ where:string; severity:string }; notes?:string; reply?:string }
// Coach assignment and the preview's "today" are fixtures for the returning client, Asha.
const mockRunningPlan = {
  today:new Date(2025,11,18), start:new Date(2025,10,30), weeks:8,
  workout:'Zone 2', minutes:25, target:4, intensity:'Heart rate 130–145 bpm',
  note:"Keep every run easy this block. If you can't talk, slow down.",
}
type RunningPlan = Omit<typeof mockRunningPlan,'intensity'> & { intensity?:string }
const runningDays = [
  {day:'Sun',strength:'Lower'}, {day:'Mon',strength:'Upper'}, {day:'Tue',run:1},
  {day:'Wed',strength:'Lower'}, {day:'Thu',strength:'Upper',run:2},
  {day:'Fri'}, {day:'Sat'},
] as const
const effortNumbers = [1,2,3,4,5,6,7,8,9,10]
const effortBands = [['Very easy','1–2'],['Easy','3–4'],['Moderate','5–6'],['Hard','7–8'],['Max','9–10']]
const dayKey = (date:Date) => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
const timeLabel = (seconds:number) => `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,'0')}`
const paceLabel = (seconds:number,distance:number) => `${timeLabel(Math.round(seconds/distance))} /km`
const runKey = ({week,number}:RunSlot) => `${week}-${number}`
const runTitle = (slot:RunSlot) => `Run ${slot.number} · ${slot.day}`
const runSlot = (plan:RunningPlan,week:number,number:RunNumber):RunSlot => {
  const date=new Date(plan.start)
  date.setDate(date.getDate()+(week-1)*7+(number===1?2:4))
  return { week,number,day:number===1?'Tuesday':'Thursday',date }
}
const planWeek = (plan:RunningPlan) => Math.min(plan.weeks,Math.max(1,1+Math.floor((Date.UTC(plan.today.getFullYear(),plan.today.getMonth(),plan.today.getDate())-Date.UTC(plan.start.getFullYear(),plan.start.getMonth(),plan.start.getDate()))/604800000)))
const weekRuns = (plan:RunningPlan,week:number) => [runSlot(plan,week,1),runSlot(plan,week,2)]
const runActual = (log:RunLog) => `${timeLabel(log.seconds)} · ${log.distance} km · ${paceLabel(log.seconds,log.distance)} · RPE ${log.effort}`
const seedRunLogs = ():Record<string,RunLog> => Object.fromEntries([
  {week:1,number:1 as const,distance:3.7,seconds:1510},
  {week:1,number:2 as const,distance:3.8,seconds:1536},
  {week:2,number:1 as const,distance:3.9,seconds:1540,pain:{where:'Right knee',severity:'Mild'}},
  {week:3,number:1 as const,distance:4.1,seconds:1630,reply:"Great control. Same again next week; we'll add 5 minutes in week 5."},
].map(({week,number,...data})=>{
  const slot=runSlot(mockRunningPlan,week,number)
  return [runKey(slot),{...data,date:dayKey(slot.date),effort:4}]
}))

function RunButton({children,onClick,tone='primary',type='button'}:{children:ReactNode;onClick?:()=>void;tone?:'primary'|'text';type?:'button'|'submit'}) {
  return <button type={type} className={tone==='primary'?'primary small run-primary':'run-text-button'} onClick={onClick}>{children}</button>
}

function RunChip({children,tone='neutral'}:{children:ReactNode;tone?:'neutral'|'coral'|'success'|'danger'}) {
  return <span className={`run-chip run-chip-${tone}`}>{children}</span>
}

function RunChoices<T extends string>({label,choices,value,onChange}:{label:string;choices:readonly T[];value:T;onChange:(value:T)=>void}) {
  return <div className="segmented run-segment" role="group" aria-label={label}>{choices.map(choice=><button type="button" className={value===choice?'active':''} aria-pressed={value===choice} onClick={()=>onChange(choice)} key={choice}>{choice}</button>)}</div>
}

function RunHeading({kicker,title,onBack}:{kicker:string;title:string;onBack?:()=>void}) {
  const heading=useRef<HTMLHeadingElement>(null)
  useEffect(()=>{heading.current?.focus()},[])
  return <header className="run-heading">
    {onBack&&<button type="button" className="icon-button pale run-back" aria-label="Back to Running" onClick={onBack}><Icon name="arrow" size={19}/></button>}
    <span className="eyebrow">{kicker}</span><h1 ref={heading} tabIndex={-1}>{title}</h1>
  </header>
}

function RunCard({plan,slot,log,onOpen,onLog,extra=false}:{plan:RunningPlan;slot:RunSlot;log?:RunLog;onOpen:()=>void;onLog:()=>void;extra?:boolean}) {
  const today=dayKey(plan.today), scheduled=dayKey(slot.date)
  const state=log?'Done':scheduled===today?'Today':scheduled<today?'Missed':'Upcoming'
  return <Card className="run-card">
    {extra&&<p className="run-mini-label">WEEK {slot.week}</p>}
    <div className="run-card-heading"><div className="run-inline"><span className="list-icon run-accent"><Icon name="run" size={18}/></span><h3>{runTitle(slot)}</h3></div><RunChip tone={state==='Done'?'success':state==='Today'?'coral':'neutral'}>{log&&<Icon name="check" size={14}/>} {state}</RunChip></div>
    <p className="run-muted">{plan.workout} · {plan.minutes} min{log?' planned':` · RPE ${plan.target}`}</p>
    {log&&<p className="run-actual">{runActual(log)}</p>}
    <div className="run-card-actions">
      {state==='Today'&&<RunButton onClick={onLog}>Log run</RunButton>}
      {state==='Missed'&&<RunButton onClick={onLog} tone="text">Log it anyway</RunButton>}
      {log?.reply&&<RunChip tone="coral">Coach replied</RunChip>}{log?.pain&&<RunChip tone="danger">Pain reported</RunChip>}
      <RunButton onClick={onOpen} tone="text">{log?'View run':'See details'}</RunButton>
    </div>
  </Card>
}

function RunningOverview({plan,week,setWeek,logs,toggle,onDetail,onLog}:{plan:RunningPlan;week:number;setWeek:(week:number)=>void;logs:Record<string,RunLog>;toggle:ReactNode;onDetail:(slot:RunSlot)=>void;onLog:(slot:RunSlot)=>void}) {
  const current=planWeek(plan)
  const slots=weekRuns(plan,week)
  const completed=slots.flatMap(slot=>logs[runKey(slot)]?[logs[runKey(slot)]]:[])
  const sum=(field:'distance'|'seconds'|'effort')=>completed.reduce((total,log)=>total+log[field],0)
  const extras=[runSlot(plan,2,2),runSlot(plan,4,1),runSlot(plan,2,1)].filter(slot=>slot.week!==week)
  const card=(slot:RunSlot,extra=false)=><RunCard key={runKey(slot)} plan={plan} slot={slot} log={logs[runKey(slot)]} onOpen={()=>onDetail(slot)} onLog={()=>onLog(slot)} extra={extra}/>
  return <main className="content tab-page running-page">
    <div className="page-heading run-training-heading"><div><small>Assigned by Riya</small><h1>Training</h1></div><span className="status coach-status"><Icon name="check" size={13}/>Coach assigned</span></div>
    {toggle}
    <div className="run-heading"><span className="eyebrow">RUNNING PLAN</span><h2>Week {week} of {plan.weeks}</h2><p className="run-muted">Zone 2 base · 2 runs a week</p></div>
    <div className="run-track" role="progressbar" aria-label="Running plan progress" aria-valuemin={0} aria-valuemax={plan.weeks} aria-valuenow={current}>
      {Array.from({length:plan.weeks},(_,index)=><span className={index<current?'filled':''} key={index}/>)}
    </div>
    <div className="run-weeks" role="group" aria-label="Plan week">{Array.from({length:plan.weeks},(_,index)=>{
      const value=index+1, finished=value<current
      return <button type="button" key={value} aria-label={`Week ${value}${finished?', finished':''}`} aria-pressed={week===value} onClick={()=>setWeek(value)}>{finished&&<Icon name="check" size={13}/>}W{value}</button>
    })}</div>
    <div className="week-strip run-calendar" aria-label="Weekly strength and running schedule">{runningDays.map((item,index)=>{
      const today=week===current&&index===plan.today.getDay()
      return <div key={item.day} className={today?'today':''} aria-current={today?'date':undefined}>
        <small>{item.day}</small><span className="run-day-icons">
          {'strength' in item&&<span className="day-check"><Icon name="training" size={12}/><span className="sr-only">{item.strength} strength</span></span>}
          {'run' in item&&<span className="day-check run-day-shoe"><Icon name="run" size={12}/><span className="sr-only">Run {item.run}</span></span>}
          {!('strength' in item)&&!('run' in item)&&<span className="run-muted" aria-label="Rest">–</span>}
        </span>
      </div>
    })}</div>
    <Card className="run-card run-week-summary"><h3>{week===current?'This week':`Week ${week} summary`}</h3><div className="run-week-metrics">
      <span><strong>{completed.length} of 2</strong>Runs</span>
      <span><strong>{Math.round(sum('seconds')/60)} min</strong>{Number(sum('distance').toFixed(2))} km</span>
      <span><strong>{completed.length?Number((sum('effort')/completed.length).toFixed(1)):'–'} <small>(target {plan.target})</small></strong>Average effort</span>
    </div></Card>
    <div className="run-stack">{slots.map(slot=>card(slot))}
      <Card className="run-card run-coach"><span className="coach-avatar-small">R</span><div><span className="eyebrow">COACH NOTE</span><p>{plan.note}</p></div></Card>
      {extras.length>0&&<><SectionTitle>Other weeks</SectionTitle>{extras.map(slot=>card(slot,true))}</>}
    </div>
  </main>
}

function RunRows({rows}:{rows:[string,string][]}) {
  return <dl className="run-rows">{rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
}

function RunDetail({plan,slot,last,onBack,onLog}:{plan:RunningPlan;slot:RunSlot;last?:{slot:RunSlot;log:RunLog};onBack:()=>void;onLog:()=>void}) {
  const rows:[string,string][]=[['Workout',plan.workout],['Volume',`${plan.minutes} min`]]
  if(plan.intensity?.trim())rows.push(['Intensity',plan.intensity])
  rows.push(['Target effort',`RPE ${plan.target}`])
  const canLog=dayKey(slot.date)<=dayKey(plan.today)
  return <main className="content run-subpage">
    <RunHeading kicker={runTitle(slot).toUpperCase()} title={`${plan.workout} run`} onBack={onBack}/>
    <Card className="run-card"><RunRows rows={rows}/></Card>
    <Card className="run-card run-effort">
      <h2>Target effort</h2><p className="run-muted">RPE {plan.target} of 10, easy, you can talk in full sentences.</p>
      <div className="run-track" aria-hidden="true">{effortNumbers.map(number=><span className={number<=plan.target?'filled':''} key={number}/>)}</div>
      <div className="run-effort-bands">{effortBands.map(([label,range])=><span key={range}>{label}<b>{range}</b></span>)}</div>
    </Card>
    <Card className="run-card run-well"><h2>What is Zone 2?</h2><p>Easy, steady running. Keep your breathing calm enough to chat. Walk briefly if you need to stay easy.</p></Card>
    {last&&<Card className="run-card"><h2>Last time</h2><p className="run-actual">Run {last.slot.number} · {runActual(last.log)}</p></Card>}
    {canLog&&<div className="run-dock"><RunButton onClick={onLog}>Log this run</RunButton></div>}
  </main>
}

function RunLogger({plan,slot,onClose,onSave}:{plan:RunningPlan;slot:RunSlot;onClose:()=>void;onSave:(log:RunLog)=>void}) {
  const [date,setDate]=useState(dayKey(slot.date))
  const [editingDate,setEditingDate]=useState(false)
  const [distance,setDistance]=useState('4.2')
  const [time,setTime]=useState('26:40')
  const [hr,setHr]=useState('138')
  const [effort,setEffort]=useState(plan.target)
  const [hasPain,setHasPain]=useState<'No'|'Yes'>('No')
  const [where,setWhere]=useState('')
  const [severity,setSeverity]=useState('Mild')
  const [notes,setNotes]=useState('')
  const [error,setError]=useState('')
  const sheet=useRef<HTMLElement>(null)
  useEffect(()=>{sheet.current?.focus()},[])
  const parts=/^(\d{1,4}):([0-5]\d)$/.exec(time.trim())
  const seconds=parts?Number(parts[1])*60+Number(parts[2]):0
  const km=Number(distance.trim().replace(',','.'))
  const validPace=seconds>0&&Number.isFinite(km)&&km>0&&Number.isFinite(seconds/km)
  const today=dayKey(plan.today)
  const dateLabel=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short'}).format(new Date(`${date}T12:00`))
  const save=(event:React.FormEvent)=>{
    event.preventDefault()
    if(!validPace){setError('Enter a distance above zero and a time in minutes:seconds.');return}
    if(hr.trim()&&(!/^\d+$/.test(hr.trim())||Number(hr)<1||Number(hr)>250)){setError('Enter an average heart rate from 1 to 250 bpm, or leave it blank.');return}
    if(hasPain==='Yes'&&!where.trim()){setError('Tell your coach where you felt pain.');return}
    onSave({date,distance:km,seconds,hr:hr.trim()?Number(hr):undefined,effort,pain:hasPain==='Yes'?{where:where.trim(),severity}:undefined,notes:notes.trim()})
  }
  return <div className="sheet-layer run-sheet-layer" onClick={onClose}><section className="workout-sheet run-sheet" ref={sheet} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="run-log-title" onClick={event=>event.stopPropagation()} onKeyDown={event=>{
    if(event.key==='Escape'){event.stopPropagation();onClose()}
    if(event.key!=='Tab')return
    const items=Array.from(sheet.current?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled])')??[])
    const first=items[0], last=items[items.length-1]
    if(event.shiftKey&&(document.activeElement===first||document.activeElement===sheet.current)){event.preventDefault();last?.focus()}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
  }}>
    <div className="grabber"/><h2 id="run-log-title">Log Run {slot.number}</h2>
    <form className="run-form" onSubmit={save}>
      {editingDate?<label className="run-field">Run date<input className="run-well" type="date" required autoFocus value={date} onChange={event=>{if(event.target.value)setDate(event.target.value)}}/></label>:<button type="button" className="day-pill run-date" onClick={()=>setEditingDate(true)}><Icon name="calendar" size={16}/>{date===today?'Today, ':''}{dateLabel}<Icon name="arrow" size={14}/></button>}
      <div className="run-form-grid">
        <label className="run-field">Distance (km)<input className="run-well run-number" inputMode="decimal" value={distance} onChange={event=>setDistance(event.target.value)}/></label>
        <label className="run-field">Time (min:sec)<input className="run-well run-number" inputMode="text" value={time} onChange={event=>setTime(event.target.value)}/></label>
      </div>
      <div className="run-pace run-well"><span>Average pace</span><output aria-live="polite"><strong>{validPace?paceLabel(seconds,km):'— /km'}</strong> · worked out for you</output></div>
      <label className="run-field">Average heart rate <span className="run-muted">(optional)</span><span className="run-hr run-well"><input inputMode="numeric" value={hr} onChange={event=>setHr(event.target.value)}/><span>bpm</span></span></label>
      <fieldset><legend>How hard was it?</legend><div className="run-rpe"><div className="run-rpe-buttons">{effortNumbers.map(number=><button type="button" key={number} aria-label={`Effort ${number} of 10${number===plan.target?', target':''}`} aria-pressed={effort===number} onClick={()=>setEffort(number)}>{number}</button>)}</div></div>
        <div className="run-rpe-labels"><span>Comfortable</span><RunChip tone="coral">Target {plan.target}</RunChip><span>Max effort</span></div>
      </fieldset>
      <fieldset><legend>Any pain?</legend><RunChoices label="Any pain?" choices={['No','Yes']} value={hasPain} onChange={setHasPain}/>
        {hasPain==='Yes'&&<div className="run-pain"><label className="run-field">Where?<input className="run-well" value={where} onChange={event=>setWhere(event.target.value)} placeholder="e.g. Right knee"/></label><RunChoices label="Pain severity" choices={['Mild','Moderate','Severe']} value={severity} onChange={setSeverity}/></div>}
      </fieldset>
      <label className="run-field">Notes <span className="run-muted">(optional)</span><textarea className="run-well" rows={2} value={notes} onChange={event=>setNotes(event.target.value)} placeholder="Anything to add?"/></label>
      {error&&<p className="run-error" role="alert">{error}</p>}
      <footer className="run-sheet-actions"><RunButton type="submit">Save run</RunButton><RunButton tone="text" onClick={onClose}>Cancel</RunButton></footer>
    </form>
  </section></div>
}

function RunSummary({plan,slot,log,count,onDone}:{plan:RunningPlan;slot:RunSlot;log:RunLog;count:number;onDone:()=>void}) {
  const rows:[string,string][]=[['Time',`${plan.minutes}:00 → ${timeLabel(log.seconds)}`],['Distance',`${log.distance} km`],['Pace',paceLabel(log.seconds,log.distance)]]
  if(log.hr)rows.push(['Avg HR',`${log.hr} bpm`])
  rows.push(['Effort target',`${plan.target} → ${log.effort}`])
  return <main className="content run-subpage run-summary">
    <span className="summary-check run-accent"><Icon name="check" size={28}/></span>
    <RunHeading kicker="RUN LOGGED" title={log.effort<=plan.target?'Nice and easy.':'Run recorded.'}/>
    <Card className="run-card"><h2>Planned vs actual</h2><RunRows rows={rows}/><div className="run-inline">{log.effort===plan.target&&<RunChip tone="success">Right on target</RunChip>}{log.pain&&<RunChip tone="danger">Pain reported</RunChip>}</div>{log.pain&&<p className="run-muted">{log.pain.where} · {log.pain.severity}</p>}{log.notes&&<p className="run-muted">{log.notes}</p>}</Card>
    <Card className="run-card run-ring-card"><strong>Runs {count} of 2 {slot.week===planWeek(plan)?'this week':`in week ${slot.week}`}</strong><span className={`run-ring ${count===2?'complete':''}`} aria-hidden="true">{count===2?<Icon name="check" size={18}/>:count}</span></Card>
    <Card className="run-card run-coach">{log.reply?<><span className="coach-avatar-small">R</span><div><h2>Riya · Coach</h2><p>{log.reply}</p></div></>:<div><h2>Coach feedback</h2><p>Your coach will see this run.</p><p className="run-muted">Saved for this session only.</p></div>}</Card>
    <div className="run-dock"><RunButton onClick={onDone}>Done</RunButton></div>
  </main>
}

export default function App() {
  const [theme, setTheme] = useState<'light'|'dark'>('light')
  const [entry, setEntry] = useState<'auth'|'setup'|'app'>('auth')
  const [active, setActive] = useState('home')
  const [checkInDone, setCheckInDone] = useState(false)
  const [checkInDraft, setCheckInDraft] = useState<CheckInAnswers>({})
  const [workoutOpen, setWorkoutOpen] = useState(false)
  const [workoutDraft, setWorkoutDraft] = useState(false)
  const [upperWorkout,setUpperWorkout] = useState(false)
  const [upperDraft,setUpperDraft] = useState(false)
  const [runningPlan,setRunningPlan] = useState<RunningPlan|null>(null)
  const [trainingMode,setTrainingMode] = useState<'Strength'|'Running'>('Strength')
  const [runningWeek,setRunningWeek] = useState(()=>planWeek(mockRunningPlan))
  const [runLogs,setRunLogs] = useState<Record<string,RunLog>>(seedRunLogs)
  const [runView,setRunView] = useState<RunSlot|null>(null)
  const [logSlot,setLogSlot] = useState<RunSlot|null>(null)
  const runTrigger=useRef<HTMLElement|null>(null)
  const [assessmentOpen,setAssessmentOpen] = useState(false)
  const [previewState,setPreviewState] = useState<PreviewState>('normal')
  const [isOnline,setIsOnline] = useState(()=>navigator.onLine)
  useEffect(()=>{
    const update=()=>setIsOnline(navigator.onLine)
    window.addEventListener('online',update);window.addEventListener('offline',update)
    return()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}
  },[])
  const currentWeek=runningPlan?planWeek(runningPlan):0
  const todaySlot=runningPlan?weekRuns(runningPlan,currentWeek).find(slot=>dayKey(slot.date)===dayKey(runningPlan.today)):undefined
  const activeRunLog=runView?runLogs[runKey(runView)]:undefined
  const showingRunning=!!runningPlan&&active==='training'&&trainingMode==='Running'
  const planToggle=runningPlan?<RunChoices label="Training plan" choices={['Strength','Running']} value={trainingMode} onChange={setTrainingMode}/>:undefined
  const lastRun=runningPlan&&runView?Array.from({length:runView.week},(_,index)=>weekRuns(runningPlan,index+1)).flat().reverse().flatMap(slot=>{
    const log=runLogs[runKey(slot)]
    return slot.date<runView.date&&log?[{slot,log}]:[]
  })[0]:undefined
  const startStrength=(upper=false)=>{setUpperWorkout(upper);setWorkoutOpen(true)}
  const openRun=(slot:RunSlot)=>{setRunningWeek(slot.week);setRunView(slot);setTrainingMode('Running');setActive('training')}
  const openLog=(slot:RunSlot)=>{runTrigger.current=document.activeElement instanceof HTMLElement?document.activeElement:null;setLogSlot(slot)}
  const closeLog=()=>{setLogSlot(null);requestAnimationFrame(()=>runTrigger.current?.focus())}
  const navigate=(tab:string)=>{if(tab!==active)setRunView(null);setActive(tab)}
  return <div className={`app ${theme}`}>
    <div className={`phone-shell ${!isOnline&&entry==='app'?'is-offline':''}`}>
      {entry==='auth' ? <AuthScreen theme={theme} toggleTheme={()=>{}} onSignIn={()=>{setRunningPlan(mockRunningPlan);setTrainingMode('Strength');setRunningWeek(planWeek(mockRunningPlan));setRunLogs(seedRunLogs());setEntry('app')}} onVerified={()=>{setRunningPlan(null);setEntry('setup')}}/> : entry==='setup' ? <SetupFlow theme={theme} toggleTheme={()=>{}} onFinish={target=>{setActive(target);setEntry('app')}}/> : workoutOpen ? <WorkoutLogger upper={upperWorkout} resume={upperWorkout?upperDraft:workoutDraft} isOnline={isOnline} onClose={saved=>{setWorkoutOpen(false);(upperWorkout?setUpperDraft:setWorkoutDraft)(!saved);if(saved){setTrainingMode('Strength');navigate('training')}}}/> : assessmentOpen ? <Assessment onClose={()=>setAssessmentOpen(false)}/> : <div className="contents" inert={!!logSlot}>
        <Header theme={theme}/>
        {!isOnline&&<div className="offline-global"><Icon name="clock" size={15}/>You’re offline. Saving on this device.</div>}
        {active === 'home' && <Home onNavigate={navigate} onStartWorkout={()=>startStrength(todaySlot?.number===2)} onAssessment={()=>setAssessmentOpen(true)} previewState={previewState} onClearPreview={()=>setPreviewState('normal')} runningToday={runningPlan&&todaySlot?{date:runningPlan.today,upper:todaySlot.number===2,logged:!!runLogs[runKey(todaySlot)],onRun:()=>runLogs[runKey(todaySlot)]?openRun(todaySlot):openLog(todaySlot)}:undefined}/>}
        {active === 'checkin' && <CheckIn done={checkInDone} setDone={setCheckInDone} draft={checkInDraft} setDraft={setCheckInDraft} onNavigate={setActive} isOnline={isOnline}/>}
        {active === 'training' && (!showingRunning||!runningPlan?<Training onStartWorkout={()=>startStrength()} hasDraft={workoutDraft} previewState={previewState} onClearPreview={()=>setPreviewState('normal')} planToggle={planToggle}/>
          : runView&&activeRunLog?<RunSummary key={runKey(runView)} plan={runningPlan} slot={runView} log={activeRunLog} count={weekRuns(runningPlan,runView.week).filter(slot=>runLogs[runKey(slot)]).length} onDone={()=>setRunView(null)}/>
          : runView?<RunDetail key={runKey(runView)} plan={runningPlan} slot={runView} last={lastRun} onBack={()=>setRunView(null)} onLog={()=>openLog(runView)}/>
          : <RunningOverview plan={runningPlan} week={runningWeek} setWeek={setRunningWeek} logs={runLogs} toggle={planToggle} onDetail={openRun} onLog={openLog}/>)}
        {active === 'nutrition' && <Nutrition/>}
        {active === 'you' && <You theme={theme} setTheme={setTheme} onAssessment={()=>setAssessmentOpen(true)} onSignOut={()=>{setEntry('auth');setActive('home');setRunView(null);setLogSlot(null)}}/>}
        <nav className="tabbar" aria-label="Main navigation">
          {tabs.map(tab=><button className={active===tab.id?'active':''} key={tab.id} onClick={()=>navigate(tab.id)} aria-label={tab.label} aria-current={active===tab.id?'page':undefined}>
            <span className="tab-icon"><Icon name={tab.icon as IconName}/>{tab.id==='checkin' && active!=='checkin' && <i/>}</span>
            {active===tab.id && <span>{tab.label}</span>}
          </button>)}
        </nav>
      </div>}
      {entry==='app'&&runningPlan&&logSlot&&<RunLogger plan={runningPlan} slot={logSlot} onClose={closeLog} onSave={log=>{setRunLogs(current=>({...current,[runKey(logSlot)]:log}));setLogSlot(null);openRun(logSlot)}}/>}
    </div>
  </div>
}
