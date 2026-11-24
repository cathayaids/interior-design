import test from 'node:test';
import assert from 'node:assert/strict';
import { designContext, designProposal, proposedLook } from '../lib/design-proposal.js';
import { roomLayout } from '../lib/layout.js';

test('proposal validates choices and keeps manually selected furniture', () => {
  const choice = designProposal({palette:'warm',floor:'oak',desk:'window'});
  assert.deepEqual(choice, {palette:'warm',floor:'oak',desk:'window'});
  assert.equal(designProposal({...choice,desk:'javascript'}), null);
  const base = {sofa:'#abcabc',chairFabric:'#cccaaa'};
  const look = proposedLook(base, choice);
  assert.equal(look.sofa, base.sofa);
  assert.equal(look.chairFabric, base.chairFabric);
  assert.notEqual(look.wall, undefined);
  assert.deepEqual(designContext({idea:' 暖色 ',w:5.6,d:4.7,h:2.8,window:'半窗',hasSofa:true,privatePhoto:'unused'}),
    {idea:'暖色',w:5.6,d:4.7,h:2.8,window:'半窗',hasSofa:true});
});

test('window desk keeps sofa placement and rejects missing windows and collisions', () => {
  const room = {w:5.6,d:4.7,h:2.8,space:'客廳',windowType:'半窗'};
  const proposed = roomLayout({...room,proposalDesk:'window'});
  const desk = proposed.layout.fixtures?.find(piece => piece.t === 'desk');
  assert.ok(desk);
  assert.ok(desk.x >= proposed.window.x0 && desk.x <= proposed.window.x1);
  assert.deepEqual(proposed.layout.sofa, roomLayout(room).layout.sofa);
  assert.equal(roomLayout({...room,windowType:'無窗',proposalDesk:'window'}).layout.fixtures?.length ?? 0, 0);
  assert.equal(roomLayout({...room,positions:{sofa:{x:desk.x,z:desk.z}},proposalDesk:'window'}).layout.fixtures?.length ?? 0, 0);
});
