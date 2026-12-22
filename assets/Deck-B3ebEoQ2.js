var e=`http://schemas.openxmlformats.org/officeDocument/2006/relationships`,t=`http://schemas.openxmlformats.org/drawingml/2006/main`,n=`xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="${t}" xmlns:r="${e}"`,r=`cx="12192000" cy="6858000"`,i=`<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>`,a=[`dk1`,`lt1`,`dk2`,`lt2`,`accent1`,`accent2`,`accent3`,`accent4`,`accent5`,`accent6`,`hlink`,`folHlink`],o=[`000000`,`FFFFFF`,`111827`,`EEF2FF`,`047857`,`1D4ED8`,`A16207`,`9F1239`,`4338CA`,`0E7490`,`0000FF`,`800080`],s=`<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>`,c=`<a:latin typeface="Arial"/><a:ea typeface=""/><a:cs typeface=""/>`,l=`<a:theme xmlns:a="${t}" name="Cimulator"><a:themeElements>
  <a:clrScheme name="Cimulator">${a.map((e,t)=>`<a:${e}><a:srgbClr val="${o[t]}"/></a:${e}>`).join(``)}</a:clrScheme>
  <a:fontScheme name="Cimulator"><a:majorFont>${c}</a:majorFont><a:minorFont>${c}</a:minorFont></a:fontScheme>
  <a:fmtScheme name="Cimulator">
    <a:fillStyleLst>${s.repeat(3)}</a:fillStyleLst>
    <a:lnStyleLst>${`<a:ln>${s}</a:ln>`.repeat(3)}</a:lnStyleLst>
    <a:effectStyleLst>${`<a:effectStyle><a:effectLst/></a:effectStyle>`.repeat(3)}</a:effectStyleLst>
    <a:bgFillStyleLst>${s.repeat(3)}</a:bgFillStyleLst>
  </a:fmtScheme>
</a:themeElements></a:theme>`;function u(...t){return`<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${t.map(([t,n],r)=>`<Relationship Id="rId${r+1}" Type="${e}/${t}" Target="${n}"/>`).join(``)}</Relationships>`}function d(e,t){return`<Override PartName="/ppt/${e}.xml" ContentType="application/vnd.openxmlformats-officedocument.${t}+xml"/>`}function f(e,t){let o=Array.from({length:t},(e,t)=>t+1);return e.add(`[Content_Types].xml`,`<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
    <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
    <Default Extension="png" ContentType="image/png"/>
    ${d(`presentation`,`presentationml.presentation.main`)}
    ${d(`slideMasters/slideMaster1`,`presentationml.slideMaster`)}
    ${d(`slideLayouts/slideLayout1`,`presentationml.slideLayout`)}
    ${d(`theme/theme1`,`theme`)}
    ${o.map(e=>d(`slides/slide`+e,`presentationml.slide`)).join(``)}
  </Types>`),e.add(`_rels/.rels`,u([`officeDocument`,`ppt/presentation.xml`])),e.add(`ppt/presentation.xml`,`<p:presentation ${n}>
    <p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
    <p:sldIdLst>${o.map(e=>`<p:sldId id="${255+e}" r:id="rId${e+1}"/>`).join(``)}</p:sldIdLst>
    <p:sldSz ${r}/><p:notesSz cx="6858000" cy="9144000"/>
  </p:presentation>`),e.add(`ppt/_rels/presentation.xml.rels`,u([`slideMaster`,`slideMasters/slideMaster1.xml`],...o.map(e=>[`slide`,`slides/slide${e}.xml`]))),e.add(`ppt/theme/theme1.xml`,l),e.add(`ppt/slideMasters/slideMaster1.xml`,`<p:sldMaster ${n}>
    <p:cSld>${i}</p:spTree></p:cSld>
    <p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" ${a.slice(4).map(e=>`${e}="${e}"`).join(` `)}/>
    <p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
  </p:sldMaster>`),e.add(`ppt/slideMasters/_rels/slideMaster1.xml.rels`,u([`slideLayout`,`../slideLayouts/slideLayout1.xml`],[`theme`,`../theme/theme1.xml`])),e.add(`ppt/slideLayouts/slideLayout1.xml`,`<p:sldLayout ${n} type="blank" preserve="1">
    <p:cSld name="Blank">${i}</p:spTree></p:cSld>
  </p:sldLayout>`),e.add(`ppt/slideLayouts/_rels/slideLayout1.xml.rels`,u([`slideMaster`,`../slideMasters/slideMaster1.xml`])),(t,a,o,s)=>{let c=`Cimulator step `+a;e.add(`ppt/media/step-${a}.png`,s),e.add(`ppt/slides/_rels/slide${t}.xml.rels`,u([`slideLayout`,`../slideLayouts/slideLayout1.xml`],[`image`,`../media/step-${a}.png`])),e.add(`ppt/slides/slide${t}.xml`,`<p:sld ${n}><p:cSld name="${c}">${i}
      <p:pic>
        <p:nvPicPr><p:cNvPr id="2" name="${c}" descr="${(o||c).replace(/[^\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu,` `).replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`)}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>
        <p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill>
        <p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${r}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr>
      </p:pic></p:spTree></p:cSld></p:sld>`)}}export{f as deck};