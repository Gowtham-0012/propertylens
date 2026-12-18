import os
from pathlib import Path
import reportlab
from io import BytesIO
from threading import Lock
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import SimpleDocTemplate, Paragraph, Table, TableStyle, Image, PageBreak, Spacer

for name, win, linux, fallback in [
        ('Body','segoeui','DejaVuSans','Vera'),
        ('Strong','segoeuib','DejaVuSans-Bold','VeraBd'),
        ('TitleFace','georgia','DejaVuSerif','Vera')]:
    configured = os.getenv('PROPERTYLENS_FONT_' + name.upper())
    paths = [Path('C:/Windows/Fonts') / (win+'.ttf'),
             Path('/usr/share/fonts/truetype/dejavu') / (linux+'.ttf'),
             Path(reportlab.__file__).parent / 'fonts' / (fallback+'.ttf')]
    file = Path(configured) if configured else next(p for p in paths if p.is_file())
    pdfmetrics.registerFont(TTFont(name, str(file)))


class EvidenceImage(Image):
    def draw(self):
        super().draw()
        # The canvas now owns the encoded image. Drop the decoded RGB buffer.
        self._img = None


navy = HexColor('#183448')
gold = HexColor('#BB985E')
lock = Lock()


def make_pdf(d, images):
    with lock:
        return render(d, images)


def render(d, images):
    out = BytesIO()
    pdf = SimpleDocTemplate(out, pagesize=A4, leftMargin=45, rightMargin=45,
                            topMargin=66, bottomMargin=58, title='Property Condition Assessment Report',
                            author='PropertyLens')
    story = []
    add = story.append
    version = str(d['report_version'])
    status = d['status']
    mark = {'Approved':'', 'Outdated':'OUTDATED','Reviewed':'NOT APPROVED'}.get(status,'DRAFT')

    def frame(c, doc):
        if doc.page > 180:
            raise ValueError('Oversize')
        c.setFillColor(gold)
        c.rect(0,836,596,6,fill=1,stroke=0)
        c.setFillColor(navy)
        c.setFont('Strong',15)
        c.drawString(50,798,'PropertyLens')
        c.setFont('Strong',9)
        c.drawRightString(545,798,('HISTORICAL   /   ' if d['historical'] else '')+status.upper()+'    /    v'+version)
        c.setStrokeColor(gold)
        for y in (786,46):
            c.line(50,y,545,y)
        c.setFont('Body',8)
        c.drawString(50,30,'PRIVATE    /    '+d['report_id'])
        c.drawRightString(545,30,'PAGE   '+str(doc.page))
        if mark:
            c.setFillColor(HexColor('#994131'))
            c.setFont('Strong',10)
            c.drawString(340,30,mark)
            c.saveState()
            c.translate(30,310)
            c.rotate(90)
            c.setFont('Strong',21)
            c.setFillColor(HexColor('#D9BBB2'))
            c.drawString(0,0,mark)
            c.restoreState()

    def para(value, size=10, face='Body', color=navy, keep=False):
        text = '' if value is None else str(value).strip()
        if text in ('', '?'):
            text = 'Not provided'
        return Paragraph(escape(text).replace('\n','<br/>'),
                         ParagraphStyle('lens',fontName=face,fontSize=size,leading=size*1.42,
                                        textColor=color,spaceAfter=7,keepWithNext=keep))

    def heading(title, size=15):
        add(para(title,size,'TitleFace',keep=True))

    def page(title):
        add(PageBreak())
        heading(title,22)

    def table(headers, rows, widths):
        cells = [[para(h,9,'Strong',HexColor('#FFFFFF')) for h in headers]]
        for row in rows:
            cells.append([para(v,9,'Body' if i else 'Strong') for i,v in enumerate(row)])
        t = Table(cells,colWidths=widths,repeatRows=1,splitInRow=1,spaceAfter=14)
        t.setStyle(TableStyle([('BACKGROUND',(0,0),(-1,0),navy),
                               ('ROWBACKGROUNDS',(0,1),(-1,-1),[HexColor('#EEF3F4'),HexColor('#FFFFFF')]),
                               ('VALIGN',(0,0),(-1,-1),'TOP'),
                               ('TOPPADDING',(0,0),(-1,-1),6),('BOTTOMPADDING',(0,0),(-1,-1),6)]))
        add(t)

    def photo(p,height):
        scale = min(490/p['width'],height/p['height'])
        add(EvidenceImage(BytesIO(images[p['evidence_id']]),p['width']*scale,p['height']*scale))
        add(Spacer(1,8))
        add(para(p['evidence_id']+'   /   '+p['category'],9,'Strong'))

    info = d['property_info']
    address = ' '.join(info['address'].split()) or 'Address not provided'
    name = info.get('property_name')
    latest = next((a['reviewer'] for a in reversed(d['audit']) if a.get('reviewer')), 'Not recorded')
    add(Spacer(1,18))
    add(para('VISUAL EVIDENCE     /     PROPERTYLENS',11,'Strong'))
    heading('Property Condition Assessment Report',29)
    if name:
        add(para(name,13,'Strong'))
    add(para(address,13,'Strong'))
    table(['Record','Details'], [('Report',d['report_id']+' / v'+version),('Status',status),
          ('Assessment date',d['assessment_date'][:10]),('Generated UTC',d['exported_at'][:19]),
          ('Latest reviewer',latest)], [130,360])
    photo(next((p for p in d['photos'] if p['category']=='Exterior'),d['photos'][0]),225)
    page('01    Executive summary')
    stats = d['statistics']
    ai = d['original_ai'] or {}
    add(para(d['summary'],12))
    table(['Fields','Coverage','Defects','Verify','AI photos'],[[stats['total'],
          str(stats['coverage'])+'%' if stats['coverage'] is not None else 'N/A',stats['defects'],
          stats['verification_required'],ai.get('photo_count',0)]],[98]*5)
    add(para('Coverage measures visually rated fields. It is not a property condition score or an AI accuracy percentage.',10,'Strong'))
    heading('Property and location')
    if name:
        add(para(name,11,'Strong'))
    add(para(address))
    add(para(' / '.join(str(v) for k,v in info.items() if k not in ('address','property_name') and v)))
    add(para('Map imagery and provider measurements are omitted. Any coordinates shown were supplied independently by the user.'))
    heading('Scope and limitations')
    for line in d['limitations']:
        add(para(line))
    add(para('Analysis model: '+ai['model_version'] if ai else 'Manual assessment without AI analysis.'))
    active = {r['id']:r for r in d['observations'] if r['review_status']!='Rejected'}
    page('02    Detailed condition assessment')
    rows = []
    for f in d['fields']:
        lines = []
        for key in f['observation_ids']:
            r = active[key]
            v = r['values']
            lines.extend([key+' / '+r['source']+' / '+r['review_status'],v['visible_observation'],
                          ', '.join(v['evidence_ids'])+(' / Verify on site' if key in d['verification_ids'] else ' / No verification flag')])
            if v['inspector_notes']:
                lines.append('Reviewer: '+v['inspector_notes'])
        rows.append([f['category'],f['component'],f['condition']+(' / Conflict' if f['conflict'] else ''),
                     '\n'.join(lines) or 'No observation recorded'])
    table(['Category','Component','Rating','Visible evidence and notes'],rows,[92,110,90,198])
    page('03    Defect register')
    if not d['defect_register']:
        add(para('No active register entries. Hidden defects cannot be ruled out.'))
    for r in d['defect_register']:
        v = r['values']
        heading(r['defect_id']+'   /   '+v['component'])
        table(['Record','Details'],[('Classification',r['category']+' / '+r['designation']),
              ('Visible observation',v['visible_observation']),('Interpretation',v['possible_defect']),
              ('Condition / severity',v['condition']+' / '+v['severity']),('Urgency',v['urgency']),
              ('Evidence',', '.join(v['evidence_ids'])),('Next action',v['recommended_next_action']),
              ('Verification','Required' if r['verification_required'] else 'Not flagged'),
              ('Review',r['source']+' / '+r['review_status']),('Notes',v['inspector_notes'])],[125,365])
    heading('Recommendations by urgency')
    if not d['recommendations']:
        add(para('No recommendations recorded.'))
    for urgency in ('Prompt professional review','Soon','Routine','Unknown'):
        for key,r in active.items():
            v = r['values']
            if v['urgency']==urgency and v['recommended_next_action']:
                add(para(urgency+' / '+v['component']+' / '+key,10,'Strong',keep=True))
                add(para(v['recommended_next_action']+(' - Verification required on site' if key in d['verification_ids'] else '')))
    for p in d['photos']:
        page('04    Photograph evidence')
        photo(p,410)
        add(para(p['description'] or 'No user description supplied.'))
        heading('Linked observations')
        linked = [key+' / '+r['values']['visible_observation'] for key,r in active.items()
                  if p['evidence_id'] in r['values']['evidence_ids']]
        for line in linked or ['No active observation cites this image.']:
            add(para(line))
    page('05    Human review and approval')
    add(para(status,13,'Strong'))
    for name,event in [('Last review',next((e for e in reversed(d['audit']) if e['action']=='Reviewed'),None)),('Approval',d['approval'])]:
        add(para(name+' / '+((event['reviewer'] or 'Unnamed')+' / '+event['timestamp']+
                 (' / Account' if event.get('authenticated') else ' / Self-reported') if event else 'Not recorded for this version')))
    heading('Inspector notes')
    add(para(d['inspector_notes'] or 'None recorded.'))
    if d['audit']:
        heading('Review activity')
        table(['UTC','Reviewer','Decision and reason'],[[e['timestamp'][:19],e['reviewer'] or 'Unnamed',
              e['action']+' '+(e['target'] or '')+' '+e['reason']] for e in d['audit']],[117,112,261])
    page('06    Methodology and limitations')
    add(para('Where used, Gemini provides preliminary visual observations. Interpretations are hypotheses. Human edits are separate from the original AI record. Confidence is uncalibrated.'))
    add(para('Coverage equals visually rated fields divided by all fields except Not applicable, multiplied by 100. Unknown and Not visible remain in the denominator without a condition penalty.'))
    table(['Condition','Definition'],list(d['ratings'].items()),[130,360])
    add(para('Seek qualified professional inspection for uncertain, inaccessible or potentially serious issues. Photographs cannot establish hidden causes.'))
    add(para('This report is not a certified structural inspection, property valuation or guarantee of property safety.',11,'Strong'))
    pdf.build(story,onFirstPage=frame,onLaterPages=frame)
    return out.getvalue()
