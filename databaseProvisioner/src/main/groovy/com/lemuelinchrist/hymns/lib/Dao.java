package com.lemuelinchrist.hymns.lib;

import com.lemuelinchrist.hymns.lib.beans.HymnsEntity;
import com.lemuelinchrist.hymns.lib.beans.StanzaEntity;
import com.lemuelinchrist.hymns.lib.beans.LinkEntity;

import jakarta.persistence.EntityManager;
import jakarta.persistence.EntityManagerFactory;
import jakarta.persistence.Persistence;
import jakarta.persistence.Query;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Created by lemuelcantos on 31/10/15.
 */
public class Dao {

    private final EntityManager em;

    public Dao() {
        EntityManagerFactory factory = Persistence.createEntityManagerFactory(Constants.HYMNS_UNIT);
        em = factory.createEntityManager();

    }

    public HymnsEntity find(String HymnId) {
        return em.find(HymnsEntity.class, HymnId);

    }

    public List findAll() {
        return findAll(null);

    }

    public List findAll(String where) {
        try {
            StringBuilder queryString = new StringBuilder("select h from HymnsEntity h");
            if (where!=null && !where.isEmpty()) {
                queryString.append(" where ").append(where);
            }
            Query query = em.createQuery(queryString.toString());
            List hymns = query.getResultList();

            return hymns;
        } catch (Exception e) {
            throw new RuntimeException(e);
        }

    }

    /**
     * The stanza ids of each hymn that delete() removed, in stanza order. save() gives them back to the same hymn's
     * stanzas, so re-provisioning a hymn that did not change writes the same rows to hymns.sql (new ids from the
     * SEQUENCE made every stanza of the range differ in git, and the counter with it).
     */
    private final java.util.Map<String, List<Integer>> freedStanzaIds = new java.util.HashMap<>();

    public void save(HymnsEntity hymn) {
        List<Integer> reuse = freedStanzaIds.remove(hymn.getId());
        if (reuse != null && hymn.getStanzas() != null) {
            int i = 0;
            for (StanzaEntity stanza : hymn.getStanzas()) {
                if (i >= reuse.size()) break;
                stanza.setId(reuse.get(i++));
            }
        }
        em.getTransaction().begin();
        em.persist(hymn);
        if(hymn.getParentHymn()!=null && !hymn.getParentHymn().isEmpty()) {
            HymnsEntity parentHymn = em.find(HymnsEntity.class, hymn.getParentHymn());
            if(parentHymn==null) {
                throw new RuntimeException("parentHymn is non-existent: " +hymn.getId());
            }

            if (hymn.getTune() == null || hymn.getTune().isEmpty()) {
                hymn.setTune(parentHymn.getTune());
            }
            // a translation of a New Tune is one too (its page says so)
            if (hymn.getNewTune() == null && parentHymn.getNewTune() != null && parentHymn.getNewTune() == 1) {
                hymn.setNewTune(1);
            }

            // Get current related set
            Set<String> relatedSet = parentHymn.getRelated();
            if (relatedSet == null) {
                relatedSet = new HashSet<>();
            }

            // Add the new hymn ID
            relatedSet.add(hymn.getId());

            // IMPORTANT: Use the setter to let JPA know it changed
            parentHymn.setRelated(relatedSet);
        }
        em.getTransaction().commit();
        System.out.println("Hymn " + hymn.getId() + " saved!");
    }


    public void save(LinkEntity link) {
        em.getTransaction().begin();
        em.persist(link);
        em.getTransaction().commit();
        System.out.println("Link " + link.getHymnId() + " saved!");
    }

    /** Saves a link of a hymn that is not a piano video: kind "youtube" or "soundcloud", the order among that kind from 1. */
    public void saveLink(String hymnId, String kind, String url, int order) {
        LinkEntity link = new LinkEntity();
        link.setHymnId(hymnId);
        link.setKind(kind);
        link.setUrl(url);
        link.setOrder(order);
        save(link);
    }

    /** Copies of a hymn's YouTube and SoundCloud links (delete() removes the originals), to save again after a replace. */
    public List<LinkEntity> copyLinks(String hymnId) {
        List<LinkEntity> copies = new ArrayList<>();
        for (Object o : em.createNativeQuery("select * from link where hymn_id = ?1 and kind in ('youtube', 'soundcloud') order by kind, n_order", LinkEntity.class)
                .setParameter(1, hymnId).getResultList()) {
            LinkEntity l = (LinkEntity) o;
            LinkEntity c = new LinkEntity();
            c.setHymnId(l.getHymnId());
            c.setKind(l.getKind());
            c.setLabel(l.getLabel());
            c.setUrl(l.getUrl());
            c.setOrder(l.getOrder());
            copies.add(c);
        }
        return copies;
    }

    /** Deletes the links of a kind with a label (a run of an importer starts by removing its own rows, so it can be repeated). */
    public void deleteLinks(String kind, String label) {
        em.getTransaction().begin();
        em.createNativeQuery("delete from link where kind = ?1 and label = ?2")
                .setParameter(1, kind).setParameter(2, label).executeUpdate();
        em.getTransaction().commit();
    }

    /**
     * Deletes the recordings that ImportNycypcdYoutube wrote: the youtube or soundcloud rows with a publisher or an album,
     * excluding hand-added "SoundCloud N" rows; and, for the books whose files have a sync (S, SY, GY, POR, POY, POL), the
     * rows with neither publisher nor album: the links a book's editor wrote in the file, which the import writes again from
     * recordings.tsv. Such rows on other books are links added by hand and stay.
     */
    public void deleteImportedRecordings() {
        em.getTransaction().begin();
        em.createNativeQuery("delete from link where kind in ('youtube', 'soundcloud')"
                + " and ((coalesce(label, '') <> '' or coalesce(album, '') <> '')"
                + " and coalesce(label, '') not like 'SoundCloud %'"
                // the links of a book's editor (no publisher, no album) of the books whose files have a sync: imported from recordings.tsv too
                + " or (coalesce(label, '') = '' and coalesce(album, '') = ''"
                + " and hymn_id in (select _id from hymns where hymn_group in ('S', 'SY', 'GY', 'POR', 'POY', 'POL'))))")
                .executeUpdate();
        em.getTransaction().commit();
    }

    /** Trimmed tune codes that already have a non-imported instrumental link (e.g. SoundCloud). */
    public Set<String> existingInstrumentalTunes() {
        Set<String> tunes = new HashSet<>();
        for (Object o : em.createNativeQuery("select distinct hymn_id from link where instrumental = 1").getResultList()) {
            if (o != null) tunes.add(o.toString().trim());
        }
        return tunes;
    }

    public void addRelatedHymn(String parentHymn, String relatedToAdd) {
        if (parentHymn == null || parentHymn.isEmpty()) {
            System.out.println("Warning! no parent hymn! exiting");
            return;
        }
        em.getTransaction().begin();
        HymnsEntity parentEntity = em.find(HymnsEntity.class, parentHymn);
        Set<String> relatedSet = parentEntity.getRelated();
        if (relatedSet == null) {
            relatedSet = new HashSet<String>();
        }
        relatedSet.add(relatedToAdd);
        parentEntity.setRelated(relatedSet);
        System.out.println("related: " + parentEntity.getRelated());
        em.getTransaction().commit();
        System.out.println("adding of Related Hymn successful, Hymn " + parentEntity.getId() + " saved!");


    }

    public void removeRelatedHymn(String hymnId, String relatedToRemove) {
        em.getTransaction().begin();
        HymnsEntity entity = em.find(HymnsEntity.class, hymnId);
        if (entity != null) {
            entity.removeRelated(relatedToRemove);
        }
        em.getTransaction().commit();
    }

    public void fixParentHymnOfChildren(String parentHymn) {
        HymnsEntity parentEntity = em.find(HymnsEntity.class, parentHymn);
        Set<String> relatedSet = parentEntity.getRelated();
        System.out.println("*** Parent Hymn: " + parentEntity.getId());
        for(String related: relatedSet) {
            HymnsEntity relatedEntity = em.find(HymnsEntity.class, related);
            if(relatedEntity==null) {
                System.out.println(related + " nonexistent");
                continue;
            }

            if(relatedEntity.getParentHymn()==null) {
                System.out.println("assigning parent hymn of " + relatedEntity.getId() + " to " + parentEntity.getId());
                em.getTransaction().begin();
                relatedEntity.setParentHymn(parentEntity.getId());
                em.getTransaction().commit();
            }

        }

    }

    public void delete(String hymnId) {
        try {


            System.out.println("looking up: " + hymnId);
            HymnsEntity hymn = em.find(HymnsEntity.class, hymnId);
            if(hymn==null) {
                System.out.println("Hymn not found");
                return;
            }
            System.out.println("trying to delete hymn " + hymn.getId());


            em.getTransaction().begin();
            // its YouTube and SoundCloud links go with it (its piano links belong to the hymn's tune, they stay)
            em.createNativeQuery("delete from link where hymn_id = ?1 and kind in ('youtube', 'soundcloud')")
                    .setParameter(1, hymnId).executeUpdate();
            if (hymn.getStanzas() != null && !hymn.getStanzas().isEmpty()) {
                List<StanzaEntity> ordered = new ArrayList<>(hymn.getStanzas());
                ordered.sort(java.util.Comparator.comparingInt(StanzaEntity::getOrder).thenComparingInt(StanzaEntity::getId));
                List<Integer> ids = new ArrayList<>();
                for (StanzaEntity st : ordered) ids.add(st.getId());
                freedStanzaIds.put(hymnId, ids);
            }
            em.remove(hymn);
            if(hymn.getParentHymn()!=null && !hymn.getParentHymn().isEmpty()) {
                HymnsEntity parentHymn = em.find(HymnsEntity.class, hymn.getParentHymn());
                parentHymn.removeRelated(hymn.getId());
            }
            em.getTransaction().commit();

            System.out.println("hymn " + hymn.getId() + " DELETED!");
        } catch (Exception e) {
            throw new RuntimeException(e);
        } finally {

        }

    }

    public static void main(String[] args) {
        Dao dao = new Dao();
    }

    public void changeHymnNumber(String previousHymnId, String newHymnGroup, String newHymnNo) {
        System.out.println("changing hymn ID from " + previousHymnId + " to " + newHymnGroup + newHymnNo);
        HymnsEntity hymn = find(previousHymnId);
        if(hymn!=null && em.contains(hymn)) {
            em.detach(hymn);
        }
        hymn.setId(newHymnGroup + newHymnNo);
        hymn.setNo(newHymnNo);
        hymn.setHymnGroup(newHymnGroup);

        for (StanzaEntity stanza : hymn.getStanzas()) {
            stanza.setId(0);
        }

        save(hymn);
        Set<String> relatedSet = hymn.getRelated();

        // change parents of related hymns
        for (String related : relatedSet) {
            if (related == null || related.isEmpty()) continue;
            if (related.equals("CS330")) continue;
            System.out.println("finding relatd: " + related);

            HymnsEntity relatedHymn = find(related);
            if (relatedHymn.getParentHymn().equals(previousHymnId)) {
                em.getTransaction().begin();
                relatedHymn.setParentHymn(newHymnGroup + newHymnNo);
                em.getTransaction().commit();
                System.out.println("changed parent hymn of " + related + " to " + newHymnGroup + newHymnNo);
            }
        }

        List allhymns = findAll();
        for(Object o: allhymns) {
            HymnsEntity hymnCursor = (HymnsEntity) o;
            if(hymnCursor.getRelated()!=null && hymnCursor.getRelated()
                    .contains(previousHymnId) && !hymnCursor.getRelated().contains(newHymnGroup + newHymnNo)){
                HashSet<String> newSet = new HashSet<>(hymnCursor.getRelated());
                newSet.remove(previousHymnId);
                newSet.add(newHymnGroup + newHymnNo);

                em.getTransaction().begin();
                hymnCursor.setRelated(newSet);
                em.getTransaction().commit();
                System.out.println("found hymn" + hymnCursor.getId() + " referencing old number");

            }
        }

        em.getEntityManagerFactory().getCache().evictAll();


        delete(previousHymnId);
        System.out.println("hymn ID changed from " + previousHymnId + " to " + newHymnGroup + newHymnNo);
        System.out.println("Warning! please manually change sheet music numbers!");

    }

    // note this method doesnt clear related of Hymn but the related of child hymns
    public void clearRelatedOfChildren(String hymnId) {
        HymnsEntity hymn = find(hymnId);
        for (String related : hymn.getRelated()) {
            if (related == null || related.isEmpty()) continue;
            if (related.equals("CS330")) continue;
            System.out.println("finding relatd: " + related);

            HymnsEntity relatedHymn = find(related);
            if (relatedHymn.getParentHymn().equals(hymnId)) {
                System.out.println("Cleanring related of Hymn " + related);
                em.getTransaction().begin();
                relatedHymn.setRelated(null);
                em.getTransaction().commit();

            }

        }

    }

    public void saveTune(HymnsEntity hymn, String tune) {
        System.out.println("saving tune of hymn: " + hymn.getId());
        System.out.println("tune is: " + tune);
        em.getTransaction().begin();
        hymn.setTune(tune);
        em.getTransaction().commit();
        System.out.println("save successful!");
    }

    public void removeAllTS() {
        List<HymnsEntity> hymns = findAll();
        for(HymnsEntity hymn: hymns) {
            System.out.println("******* Examining hymn: " + hymn.getId());
            String relatedToRemove=null;
            if (hymn.getRelated()==null) continue;
            for(String related: hymn.getRelated()) {
                if(related.contains("TS")) {
                    System.out.println("Removing " + related);
                    relatedToRemove=related;
                    break;
                }
            }
            if (relatedToRemove!=null) {
                em.getTransaction().begin();
                Set<String> related = hymn.getRelated();
                related.remove(relatedToRemove);
                hymn.setRelated(related);
                em.getTransaction().commit();
            }
        }
    }

    public void changeStanza(String hymnId, int stanzaId, String replacement ) {
        HymnsEntity hymn = find(hymnId);
        for(StanzaEntity stanza: hymn.getStanzas()) {
            if(stanza.getId()==stanzaId) {
                em.getTransaction().begin();
                stanza.setText(replacement);
                em.getTransaction().commit();
            }
        }

    }

    public void fixFirstStanzaLine() {
        List<HymnsEntity> hymns = findAll("h.firstStanzaLine IS NULL");
        for(HymnsEntity hymn: hymns) {
            System.out.println("fixing hymn: " + hymn.getId());
            System.out.println("first stanza: " + hymn.getFirstStanzaLine());
            System.out.println("first chorus: " + hymn.getFirstChorusLine());
            em.getTransaction().begin();
            hymn.setFirstStanzaLine(hymn.getFirstChorusLine());
            hymn.setFirstChorusLine(null);
            em.getTransaction().commit();
        }
    }

    public void changeRelatedHymn(String parentHymn, String related) {
        if (parentHymn == null || parentHymn.isEmpty()) {
            System.out.println("Warning! no parent hymn! exiting");
            return;
        }
        em.getTransaction().begin();
        HymnsEntity parentEntity = em.find(HymnsEntity.class, parentHymn);
        parentEntity.setRelatedString(related);
        System.out.println("related: " + parentEntity.getRelated());
        em.getTransaction().commit();


    }

    public void fixComposer() {
        List<HymnsEntity> hymns = findAll("h.composer LIKE '%MIDI%'");
        for(HymnsEntity hymn: hymns) {
            System.out.println("fixing hymn: " + hymn.getId());
            System.out.println("composer : " + hymn.getComposer());
            em.getTransaction().begin();
            hymn.setComposer(null);
            em.getTransaction().commit();
        }
    }

    public void changeParentHymn(String hymn, String parent) {
        if (hymn == null || hymn.isEmpty()) {
            System.out.println("Warning! no hymn! exiting");
            return;
        }
        em.getTransaction().begin();
        HymnsEntity hymnEntity = em.find(HymnsEntity.class, hymn);
        hymnEntity.setParentHymn(parent);
        System.out.println("parent hymn changed : " + hymnEntity.getId());
        em.getTransaction().commit();
    }
}
