import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { extractEmbeddedWorkbookImages } from './embedded-workbook-images.js';

function makeZip(files){
  const locals=[];const centrals=[];let offset=0;
  for(const [name,value] of Object.entries(files)){
    const fileName=Buffer.from(name);const source=Buffer.isBuffer(value)?value:Buffer.from(value);const compressed=deflateRawSync(source);
    const local=Buffer.alloc(30+fileName.length);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt16LE(8,8);local.writeUInt32LE(compressed.length,18);local.writeUInt32LE(source.length,22);local.writeUInt16LE(fileName.length,26);fileName.copy(local,30);locals.push(local,compressed);
    const central=Buffer.alloc(46+fileName.length);central.writeUInt32LE(0x02014b50,0);central.writeUInt16LE(20,4);central.writeUInt16LE(20,6);central.writeUInt16LE(8,10);central.writeUInt32LE(compressed.length,20);central.writeUInt32LE(source.length,24);central.writeUInt16LE(fileName.length,28);central.writeUInt32LE(offset,42);fileName.copy(central,46);centrals.push(central);offset+=local.length+compressed.length;
  }
  const centralData=Buffer.concat(centrals);const eocd=Buffer.alloc(22);eocd.writeUInt32LE(0x06054b50,0);eocd.writeUInt16LE(centrals.length,8);eocd.writeUInt16LE(centrals.length,10);eocd.writeUInt32LE(centralData.length,12);eocd.writeUInt32LE(offset,16);
  return Buffer.concat([...locals,centralData,eocd]);
}

test('extracts supported embedded images with their worksheet cell anchor',()=>{
  const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
  const buffer=makeZip({
    'xl/workbook.xml':'<workbook xmlns:r="r"><sheets><sheet name="Morning" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml" Type="worksheet"/></Relationships>',
    'xl/worksheets/sheet1.xml':'<worksheet xmlns:r="r"><drawing r:id="rId2"/></worksheet>',
    'xl/worksheets/_rels/sheet1.xml.rels':'<Relationships><Relationship Id="rId2" Target="../drawings/drawing1.xml" Type="drawing"/></Relationships>',
    'xl/drawings/drawing1.xml':'<xdr:wsDr><xdr:oneCellAnchor><xdr:from><xdr:col>1</xdr:col><xdr:row>2</xdr:row></xdr:from><xdr:pic><xdr:blipFill><a:blip r:embed="rId3"/></xdr:blipFill></xdr:pic></xdr:oneCellAnchor></xdr:wsDr>',
    'xl/drawings/_rels/drawing1.xml.rels':'<Relationships><Relationship Id="rId3" Target="../media/image1.png" Type="image"/></Relationships>',
    'xl/media/image1.png':png,
  });
  const result=extractEmbeddedWorkbookImages(buffer,{fileName:'shift.xlsx'});
  assert.equal(result.totalCount,1);assert.equal(result.images[0].sheetName,'Morning');assert.equal(result.images[0].cellRef,'B3');assert.equal(result.images[0].mimeType,'image/png');assert.deepEqual(result.images[0].data,png);
});

test('does not inspect non-xlsx files or accept unsafe zip paths',()=>{
  assert.deepEqual(extractEmbeddedWorkbookImages(Buffer.from('csv'),{fileName:'shift.csv'}),{images:[],totalCount:0,unsupportedCount:0});
  const zip=makeZip({'../xl/media/image1.png':Buffer.from([137,80,78,71,13,10,26,10])});
  assert.equal(extractEmbeddedWorkbookImages(zip,{fileName:'shift.xlsx'}).totalCount,0);
});
