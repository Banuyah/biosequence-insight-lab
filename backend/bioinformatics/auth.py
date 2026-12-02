import os, sqlite3, smtplib, secrets
from email.message import EmailMessage
from pathlib import Path
from datetime import datetime, timedelta, timezone
from werkzeug.security import generate_password_hash, check_password_hash
from itsdangerous import URLSafeTimedSerializer, BadSignature, SignatureExpired

DB_PATH=Path(os.getenv('AUTH_DB_PATH',Path(__file__).resolve().parents[1]/'users.sqlite3'))
def db():
    c=sqlite3.connect(DB_PATH); c.row_factory=sqlite3.Row
    c.execute('''CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL)'''); c.commit(); return c

def serializer():
    key=os.getenv('SECRET_KEY')
    if not key: raise RuntimeError('Set a strong SECRET_KEY environment variable before enabling authentication.')
    return URLSafeTimedSerializer(key,salt='bsi-password-reset')

def register(name,email,password):
    name=name.strip(); email=email.strip().lower()
    if len(name)<2: raise ValueError('Enter your full name.')
    if '@' not in email or len(email)>254: raise ValueError('Enter a valid email address.')
    if len(password)<10: raise ValueError('Password must contain at least 10 characters.')
    c=db()
    try:
        c.execute('INSERT INTO users(name,email,password_hash,created_at) VALUES(?,?,?,?)',(name,email,generate_password_hash(password),datetime.now(timezone.utc).isoformat())); c.commit()
    except sqlite3.IntegrityError: raise ValueError('An account with this email already exists.')
    finally: c.close()
    return {'name':name,'email':email}

def login(email,password):
    c=db(); row=c.execute('SELECT * FROM users WHERE email=?',(email.strip().lower(),)).fetchone(); c.close()
    if not row or not check_password_hash(row['password_hash'],password): raise ValueError('Email or password is incorrect.')
    return {'name':row['name'],'email':row['email']}

def send_reset(email,base_url):
    c=db(); row=c.execute('SELECT email FROM users WHERE email=?',(email.strip().lower(),)).fetchone(); c.close()
    # Same outward response whether the account exists or not.
    if not row: return
    token=serializer().dumps({'email':row['email']})
    frontend=os.getenv('FRONTEND_BASE_URL','http://localhost:5173')
    link=f"{frontend.rstrip('/')}/?token={token}"
    msg=EmailMessage(); msg['Subject']='BioSequence Insight Lab password reset'; msg['From']=os.environ['GMAIL_ADDRESS']; msg['To']=row['email']
    msg.set_content(f"A password reset was requested for your BioSequence Insight Lab account.\n\nOpen this one-time link within 30 minutes:\n{link}\n\nIf you did not request this, ignore this email.")
    with smtplib.SMTP('smtp.gmail.com',587,timeout=20) as s:
        s.starttls(); s.login(os.environ['GMAIL_ADDRESS'],os.environ['GMAIL_APP_PASSWORD']); s.send_message(msg)

def reset_password(token,password):
    if len(password)<10: raise ValueError('Password must contain at least 10 characters.')
    try: data=serializer().loads(token,max_age=1800)
    except SignatureExpired: raise ValueError('Reset link expired. Request a new one.')
    except BadSignature: raise ValueError('Invalid reset link. Request a new one.')
    c=db(); cur=c.execute('UPDATE users SET password_hash=? WHERE email=?',(generate_password_hash(password),data['email'])); c.commit(); changed=cur.rowcount; c.close()
    if not changed: raise ValueError('Account not found.')
    return True
