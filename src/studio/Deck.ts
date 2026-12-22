// A fixed, image-only PresentationML package. Each slide references one local
// PNG and the same blank layout. Only the accessibility text comes from users.
import type { Archive } from './Archive'

const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const drawing = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const ns = `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="${drawing}" xmlns:r="${rel}"`
const extent = 'cx="12192000" cy="6858000"'
const shapeTree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>'
const colors = ['dk1','lt1','dk2','lt2','accent1','accent2','accent3','accent4','accent5','accent6','hlink','folHlink']
const rgb = ['000000','FFFFFF','111827','EEF2FF','047857','1D4ED8','A16207','9F1239','4338CA','0E7490','0000FF','800080']
const solid = '<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'
const font = '<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>'
const theme = `<a:theme xmlns:a="${drawing}" name="Cimulator"><a:themeElements>
  <a:clrScheme name="Cimulator">${colors.map((c,i) => `<a:${c}><a:srgbClr val="${rgb[i]}"/></a:${c}>`).join('')}</a:clrScheme>
  <a:fontScheme name="Cimulator"><a:majorFont>${font}</a:majorFont><a:minorFont>${font}</a:minorFont></a:fontScheme>
  <a:fmtScheme name="Cimulator">
    <a:fillStyleLst>${solid.repeat(3)}</a:fillStyleLst>
    <a:lnStyleLst>${`<a:ln>${solid}</a:ln>`.repeat(3)}</a:lnStyleLst>
    <a:effectStyleLst>${'<a:effectStyle><a:effectLst/></a:effectStyle>'.repeat(3)}</a:effectStyleLst>
    <a:bgFillStyleLst>${solid.repeat(3)}</a:bgFillStyleLst>
  </a:fmtScheme>
</a:themeElements></a:theme>`

function links(...pairs: [string,string][]) {
  return `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${pairs.map(([kind,path],i) =>
    `<Relationship Id="rId${i+1}" Type="${rel}/${kind}" Target="${path}"/>`).join('')}</Relationships>`
}

function override(path: string, kind: string) {
  return `<Override PartName="/ppt/${path}.xml" ContentType="application/vnd.openxmlformats-officedocument.${kind}+xml"/>`
}

function description(text: string) {
  return text.replace(/[^\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,' ')
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
}

export function deck(zip: Archive, count: number) {
  const ids = Array.from({length: count}, (_,i) => i+1)
  zip.add('[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="png" ContentType="image/png"/>
    ${override('presentation','presentationml.presentation.main')}
    ${override('slideMasters/slideMaster1','presentationml.slideMaster')}
    ${override('slideLayouts/slideLayout1','presentationml.slideLayout')}
    ${override('theme/theme1','theme')}
    ${ids.map(i => override('slides/slide'+i,'presentationml.slide')).join('')}
  </Types>`)
  zip.add('_rels/.rels', links(['officeDocument','ppt/presentation.xml']))
  zip.add('ppt/presentation.xml', `<p:presentation ${ns}>
    <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
    <p:sldIdLst>${ids.map(i => `<p:sldId id="${255+i}" r:id="rId${i+1}"/>`).join('')}</p:sldIdLst>
    <p:sldSz ${extent}/><p:notesSz cx="6858000" cy="9144000"/>
  </p:presentation>`)
  zip.add('ppt/_rels/presentation.xml.rels', links(['slideMaster','slideMasters/slideMaster1.xml'],
    ...ids.map((i): [string,string] => ['slide',`slides/slide${i}.xml`])))
  zip.add('ppt/theme/theme1.xml', theme)
  zip.add('ppt/slideMasters/slideMaster1.xml', `<p:sldMaster ${ns}>
    <p:cSld>${shapeTree}</p:spTree></p:cSld>
    <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" ${colors.slice(4).map(c => `${c}="${c}"`).join(' ')}/>
    <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  </p:sldMaster>`)
  zip.add('ppt/slideMasters/_rels/slideMaster1.xml.rels', links(
    ['slideLayout','../slideLayouts/slideLayout1.xml'], ['theme','../theme/theme1.xml']))
  zip.add('ppt/slideLayouts/slideLayout1.xml', `<p:sldLayout ${ns} type="blank" preserve="1">
    <p:cSld name="Blank">${shapeTree}</p:spTree></p:cSld>
  </p:sldLayout>`)
  zip.add('ppt/slideLayouts/_rels/slideLayout1.xml.rels', links(['slideMaster','../slideMasters/slideMaster1.xml']))

  return (i: number, step: number, caption: string, png: Uint8Array) => {
    const name = 'Cimulator step '+step
    zip.add(`ppt/media/step-${step}.png`, png)
    zip.add(`ppt/slides/_rels/slide${i}.xml.rels`, links(
      ['slideLayout','../slideLayouts/slideLayout1.xml'], ['image',`../media/step-${step}.png`]))
    zip.add(`ppt/slides/slide${i}.xml`, `<p:sld ${ns}><p:cSld name="${name}">${shapeTree}
      <p:pic>
        <p:nvPicPr><p:cNvPr id="2" name="${name}" descr="${description(caption || name)}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${extent}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic></p:spTree></p:cSld></p:sld>`)
  }
}
