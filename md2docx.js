const fs = require('fs');
const { marked } = require('marked');
const {
    Document, Packer, Paragraph, TextRun, HeadingLevel,
    Table, TableRow, TableCell, WidthType, BorderStyle, AlignmentType, PageBreak
} = require('docx');

const md = fs.readFileSync('REPORTE_AUDITORIA.md', 'utf-8');
const tokens = marked.lexer(md);

const HEADING_MAP = {
    1: HeadingLevel.HEADING_1,
    2: HeadingLevel.HEADING_2,
    3: HeadingLevel.HEADING_3,
    4: HeadingLevel.HEADING_4,
    5: HeadingLevel.HEADING_5,
    6: HeadingLevel.HEADING_6
};

function inlineRuns(text) {
    const runs = [];
    const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
    let last = 0, m;
    while ((m = re.exec(text)) !== null) {
        if (m.index > last) runs.push(new TextRun(text.slice(last, m.index)));
        const tok = m[0];
        if (tok.startsWith('**')) runs.push(new TextRun({ text: tok.slice(2, -2), bold: true }));
        else if (tok.startsWith('`')) runs.push(new TextRun({ text: tok.slice(1, -1), font: 'Consolas' }));
        else runs.push(new TextRun({ text: tok.slice(1, -1), italics: true }));
        last = m.index + tok.length;
    }
    if (last < text.length) runs.push(new TextRun(text.slice(last)));
    return runs.length ? runs : [new TextRun(text)];
}

function tableFromTokens(tok) {
    const widthPct = Math.floor(100 / tok.header.length);
    const borders = {
        top: { style: BorderStyle.SINGLE, size: 4, color: '999999' },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: '999999' },
        left: { style: BorderStyle.SINGLE, size: 4, color: '999999' },
        right: { style: BorderStyle.SINGLE, size: 4, color: '999999' }
    };
    const headerRow = new TableRow({
        tableHeader: true,
        children: tok.header.map(h => new TableCell({
            width: { size: widthPct, type: WidthType.PERCENTAGE },
            shading: { fill: 'E7E6E6' },
            children: [new Paragraph({ children: [new TextRun({ text: h.text, bold: true })] })]
        }))
    });
    const dataRows = tok.rows.map(row => new TableRow({
        children: row.map(cell => new TableCell({
            width: { size: widthPct, type: WidthType.PERCENTAGE },
            children: [new Paragraph({ children: inlineRuns(cell.text) })]
        }))
    }));
    return new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
            top: borders.top, bottom: borders.bottom, left: borders.left, right: borders.right,
            insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'CCCCCC' },
            insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'CCCCCC' }
        },
        rows: [headerRow, ...dataRows]
    });
}

function codeBlock(text) {
    return text.split('\n').map(line => new Paragraph({
        children: [new TextRun({ text: line || ' ', font: 'Consolas', size: 18 })],
        shading: { fill: 'F2F2F2' },
        spacing: { before: 0, after: 0 }
    }));
}

function listParas(tok, depth = 0) {
    const out = [];
    for (const item of tok.items) {
        const text = item.tokens.filter(t => t.type === 'text').map(t => t.text).join(' ');
        out.push(new Paragraph({
            children: inlineRuns(text),
            bullet: { level: depth }
        }));
        for (const sub of item.tokens) {
            if (sub.type === 'list') out.push(...listParas(sub, depth + 1));
        }
    }
    return out;
}

const children = [];
for (const tok of tokens) {
    switch (tok.type) {
        case 'heading':
            children.push(new Paragraph({
                children: inlineRuns(tok.text),
                heading: HEADING_MAP[tok.depth],
                spacing: { before: 240, after: 120 }
            }));
            break;
        case 'paragraph':
            children.push(new Paragraph({ children: inlineRuns(tok.text), spacing: { after: 120 } }));
            break;
        case 'code':
            children.push(...codeBlock(tok.text));
            children.push(new Paragraph({ text: '' }));
            break;
        case 'list':
            children.push(...listParas(tok));
            break;
        case 'table':
            children.push(tableFromTokens(tok));
            children.push(new Paragraph({ text: '' }));
            break;
        case 'hr':
            children.push(new Paragraph({
                border: { bottom: { color: '999999', space: 1, style: BorderStyle.SINGLE, size: 6 } }
            }));
            break;
        case 'space':
            children.push(new Paragraph({ text: '' }));
            break;
        case 'blockquote':
            children.push(new Paragraph({
                children: inlineRuns(tok.text || ''),
                indent: { left: 360 },
                shading: { fill: 'F8F8F8' }
            }));
            break;
    }
}

const doc = new Document({
    creator: 'Eduardo - Secure Audit Lab',
    title: 'Reporte de Auditoria de Seguridad',
    styles: {
        default: {
            document: { run: { font: 'Calibri', size: 22 } }
        }
    },
    sections: [{ children }]
});

Packer.toBuffer(doc).then(buf => {
    fs.writeFileSync('REPORTE_AUDITORIA.docx', buf);
    console.log('REPORTE_AUDITORIA.docx ->', buf.length, 'bytes');
});
