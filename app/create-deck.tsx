import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { AnimatedPressable } from '@/components/animated-pressable';
import { Typography } from '@/constants/typography';
import { addDeckNote, createDeckDraft, getDeckById, NoteTypeId, removeDeckCover, updateDeckCover } from '@/lib/decks';
import { useAuth } from '@/providers/auth-provider';
import { db } from '@/lib/firebase';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';

type BuilderTemplate = {
  id: NoteTypeId;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  background: string;
};

type BuilderMode = 'single' | 'bulk';
type BulkNoteDraft = {
  id: string;
  labelNumber: number;
  front: string;
  back: string;
  extra: string;
};

const allTemplates: BuilderTemplate[] = [
  {
    id: 'basic',
    title: 'Basic',
    subtitle: 'One prompt, one answer',
    icon: 'albums-outline',
    accent: '#0A4D8C',
    background: '#E7F3FF',
  },
  {
    id: 'reverse',
    title: 'Reverse',
    subtitle: 'Generate both directions',
    icon: 'swap-horizontal-outline',
    accent: '#0F766E',
    background: '#E7FAF4',
  },
  {
    id: 'cloze',
    title: 'Cloze',
    subtitle: 'Hide key words in context',
    icon: 'create-outline',
    accent: '#7C3AED',
    background: '#F2EBFF',
  },
];

const templates = allTemplates.filter((template) => template.id === 'basic');

function createEmptyBulkRow(labelNumber: number): BulkNoteDraft {
  return {
    id: `bulk-row-${labelNumber}`,
    labelNumber,
    front: '',
    back: '',
    extra: '',
  };
}

export default function CreateDeckScreen() {
  const params = useLocalSearchParams<{ deckId?: string }>();
  const { user, isConfigured } = useAuth();
  const [deckName, setDeckName] = useState('');
  const [deckDescription, setDeckDescription] = useState('');
  const [noteType, setNoteType] = useState<NoteTypeId>('basic');
  const [builderMode, setBuilderMode] = useState<BuilderMode>('single');
  const [front, setFront] = useState('');
  const [back, setBack] = useState('');
  const [extra, setExtra] = useState('');
  const bulkRowCounter = useRef(4);
  const [bulkRows, setBulkRows] = useState<BulkNoteDraft[]>([
    createEmptyBulkRow(1),
    createEmptyBulkRow(2),
    createEmptyBulkRow(3),
  ]);
  const [deckId, setDeckId] = useState<string | null>(null);
  const [savingDeck, setSavingDeck] = useState(false);
  const [savingNote, setSavingNote] = useState(false);
  const [loadingDeck, setLoadingDeck] = useState(false);
  const [coverImageUrl, setCoverImageUrl] = useState('');
  const [uploadingCover, setUploadingCover] = useState(false);

  const requestedDeckId = typeof params.deckId === 'string' ? params.deckId : '';

  const selectedTemplate = allTemplates.find((template) => template.id === noteType) ?? templates[0];
  const generatedCardCount = noteType === 'reverse' ? 2 : 1;
  const validBulkNotes = bulkRows.filter((note) => note.front.trim() && note.back.trim());

  useEffect(() => {
    let cancelled = false;

    const loadDeck = async () => {
      if (!requestedDeckId) {
        return;
      }

      setLoadingDeck(true);

      try {
        const nextDeck = await getDeckById(requestedDeckId);

        if (!nextDeck || cancelled) {
          return;
        }

        setDeckId(nextDeck.id);
        setDeckName(nextDeck.title);
        setDeckDescription(nextDeck.description);
        setNoteType(nextDeck.noteType);
        setCoverImageUrl(nextDeck.coverImageUrl);
      } catch (error) {
        if (!cancelled) {
          Alert.alert('Unable to load deck', error instanceof Error ? error.message : 'Please try again.');
        }
      } finally {
        if (!cancelled) {
          setLoadingDeck(false);
        }
      }
    };

    loadDeck();

    return () => {
      cancelled = true;
    };
  }, [requestedDeckId]);

  const ensureDeckDraft = async () => {
    if (deckId) {
      return deckId;
    }

    if (!user) {
      throw new Error('Please sign in before creating a deck.');
    }

    if (!deckName.trim()) {
      throw new Error('Please enter a deck name first.');
    }

    const nextDeckId = await createDeckDraft({
      ownerId: user.uid,
      title: deckName,
      description: deckDescription,
      noteType,
    });

    setDeckId(nextDeckId);
    return nextDeckId;
  };

  const handleSaveDraft = async () => {
    setSavingDeck(true);

    try {
      const nextDeckId = await ensureDeckDraft();

      if (deckId && db) {
        await updateDoc(doc(db, 'decks', nextDeckId), {
          title: deckName.trim(),
          description: deckDescription.trim(),
          noteType,
          updatedAt: serverTimestamp(),
        });
      }

      Alert.alert('Draft saved', 'Your deck draft was saved to Firestore.');
    } catch (error) {
      Alert.alert('Unable to save draft', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingDeck(false);
    }
  };

  const handleAddNote = async () => {
    setSavingNote(true);

    try {
      if (!user) {
        throw new Error('Please sign in before adding a note.');
      }

      if (!front.trim() || !back.trim()) {
        throw new Error('Front and back are required.');
      }

      const nextDeckId = await ensureDeckDraft();

      await addDeckNote({
        deckId: nextDeckId,
        ownerId: user.uid,
        noteType,
        front,
        back,
        extra,
      });

      setFront('');
      setBack('');
      setExtra('');
      Alert.alert('Note added', 'The note was saved to your deck.');
    } catch (error) {
      Alert.alert('Unable to add note', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingNote(false);
    }
  };

  const handleAddBulkNotes = async () => {
    setSavingNote(true);

    try {
      if (!user) {
        throw new Error('Please sign in before adding notes.');
      }

      if (validBulkNotes.length === 0) {
        throw new Error('Fill at least one row with front and back first.');
      }

      const nextDeckId = await ensureDeckDraft();

      for (const note of validBulkNotes) {
        await addDeckNote({
          deckId: nextDeckId,
          ownerId: user.uid,
          noteType,
          front: note.front,
          back: note.back,
          extra: note.extra,
        });
      }

      bulkRowCounter.current = 4;
      setBulkRows([createEmptyBulkRow(1), createEmptyBulkRow(2), createEmptyBulkRow(3)]);
      Alert.alert('Notes added', `${validBulkNotes.length} notes were saved to your deck.`);
    } catch (error) {
      Alert.alert('Unable to add notes', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSavingNote(false);
    }
  };

  const updateBulkRow = (rowId: string, field: 'front' | 'back' | 'extra', value: string) => {
    setBulkRows((previous) =>
      previous.map((row) => (row.id === rowId ? { ...row, [field]: value } : row))
    );
  };

  const appendBulkRow = () => {
    const nextLabelNumber = bulkRowCounter.current;
    bulkRowCounter.current += 1;
    setBulkRows((previous) => [...previous, createEmptyBulkRow(nextLabelNumber)]);
  };

  const removeBulkRow = (rowId: string) => {
    setBulkRows((previous) => {
      if (previous.length === 1) {
        return previous.map((row) =>
          row.id === rowId ? { ...row, front: '', back: '', extra: '' } : row
        );
      }

      return previous.filter((row) => row.id !== rowId);
    });
  };


  const handlePickCover = async () => {
    try {
      if (!user) {
        throw new Error('Please sign in before uploading a cover.');
      }

      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert('Permission required', 'Allow photo library access to upload a deck cover.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        aspect: [4, 5],
        quality: 0.9,
      });

      if (result.canceled || !result.assets[0]) {
        return;
      }

      setUploadingCover(true);

      const nextDeckId = await ensureDeckDraft();
      const asset = result.assets[0];
      const upload = await updateDeckCover({
        deckId: nextDeckId,
        ownerId: user.uid,
        uri: asset.uri,
        fileName: asset.fileName || 'deck-cover.jpg',
        contentType: asset.mimeType || 'image/jpeg',
        fileSize: asset.fileSize,
        width: asset.width,
        height: asset.height,
      });

      setCoverImageUrl(upload.downloadUrl);
      Alert.alert('Cover updated', 'This deck now has a cover image.');
    } catch (error) {
      Alert.alert('Unable to upload cover', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleRemoveCover = async () => {
    if (!deckId || !user || !coverImageUrl) {
      return;
    }

    setUploadingCover(true);

    try {
      await removeDeckCover({ deckId, ownerId: user.uid });
      setCoverImageUrl('');
    } catch (error) {
      Alert.alert('Unable to remove cover', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setUploadingCover(false);
    }
  };

  return (
    <View style={styles.screen}>
      <StatusBar style="dark" />

      <ScrollView
        style={styles.content}
        contentContainerStyle={styles.contentContainer}
        showsVerticalScrollIndicator={false}>
        <View style={styles.headerRow}>
          <AnimatedPressable
            style={({ pressed }) => [styles.backButton, pressed && styles.buttonPressed]}
            onPress={() => router.back()}>
            <Ionicons name="arrow-back" size={18} color="#0B2447" />
          </AnimatedPressable>

          <View style={styles.headerCopy}>
            <Text style={styles.headerEyebrow}>Deck Builder</Text>
            <Text style={styles.headerTitle}>Create Deck</Text>
          </View>

          <AnimatedPressable
            style={({ pressed }) => [
              styles.saveChip,
              (savingDeck || loadingDeck || !isConfigured) && styles.disabledButton,
              pressed && styles.buttonPressed,
            ]}
            onPress={handleSaveDraft}
            disabled={savingDeck || loadingDeck || !isConfigured}>
            <Text style={styles.saveChipText}>{savingDeck ? 'Saving...' : 'Save Draft'}</Text>
          </AnimatedPressable>
        </View>

        <View style={styles.heroCard}>
          <View style={styles.heroTopRow}>
            <View style={styles.heroBadge}>
              <Ionicons name="flash-outline" size={14} color="#0A4D8C" />
              <Text style={styles.heroBadgeText}>Deck setup</Text>
            </View>
            <Text style={styles.heroMeta}>{loadingDeck ? 'Loading deck...' : deckId ? 'Saved to Firestore' : 'New draft'}</Text>
          </View>

          <Text style={styles.heroTitle}>Set your deck once, then keep adding cards.</Text>
          <Text style={styles.heroCopy}>
            Start by naming the deck, choose the note type, then add as many notes as you need.
          </Text>

          <View style={styles.deckForm}>
            <View style={styles.fieldGroup}>
              <Text style={styles.heroFieldLabel}>Deck Name</Text>
              <TextInput
                style={styles.heroInput}
                placeholder="Give this deck a clear name"
                placeholderTextColor="#A8CFFF"
                value={deckName}
                onChangeText={setDeckName}
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.heroFieldLabel}>Description</Text>
              <TextInput
                style={styles.heroTextarea}
                multiline
                placeholder="Short context for this deck"
                placeholderTextColor="#A8CFFF"
                value={deckDescription}
                onChangeText={setDeckDescription}
              />
            </View>
          </View>

          <View style={styles.deckSetupRow}>
            <View style={[styles.setupBox, styles.setupBoxLarge]}>
              <Text style={styles.setupLabel}>Deck</Text>
              <Text style={styles.setupValue}>{deckName.trim() || 'Untitled Deck'}</Text>
              <Text style={styles.setupHint}>{deckId ? `Deck ID: ${deckId.slice(0, 8)}` : 'Not saved yet'}</Text>
            </View>
            <View style={styles.setupBox}>
              <Text style={styles.setupLabel}>Note type</Text>
              <Text style={styles.setupValue}>{selectedTemplate.title}</Text>
              <Text style={styles.setupHint}>{generatedCardCount} cards per note</Text>
            </View>
          </View>

          <View style={styles.coverPanel}>
            <View style={styles.coverHeader}>
              <View>
                <Text style={styles.coverTitle}>Deck Cover</Text>
                <Text style={styles.coverCopy}>Add one image to represent this deck in your library and the marketplace.</Text>
              </View>
              <View style={styles.coverStatusPill}>
                <Text style={styles.coverStatusText}>{coverImageUrl ? 'Ready' : 'Optional'}</Text>
              </View>
            </View>

            {coverImageUrl ? (
              <Image source={{ uri: coverImageUrl }} style={styles.coverPreview} contentFit="cover" />
            ) : (
              <View style={styles.coverEmptyState}>
                <Ionicons name="image-outline" size={24} color="#0A4D8C" />
                <Text style={styles.coverEmptyText}>No cover uploaded yet</Text>
              </View>
            )}

            <View style={styles.coverActions}>
              <AnimatedPressable
                wrapperStyle={styles.coverActionWrap}
                style={({ pressed }) => [styles.coverPrimaryButton, uploadingCover && styles.disabledButton, pressed && styles.buttonPressed]}
                onPress={handlePickCover}
                disabled={uploadingCover || loadingDeck || !isConfigured}>
                {uploadingCover ? <ActivityIndicator color="#0A4D8C" /> : <Text style={styles.coverPrimaryButtonText}>{coverImageUrl ? 'Replace Cover' : 'Upload Cover'}</Text>}
              </AnimatedPressable>
              {coverImageUrl ? (
                <AnimatedPressable
                  wrapperStyle={styles.coverActionWrap}
                  style={({ pressed }) => [styles.coverSecondaryButton, uploadingCover && styles.disabledButton, pressed && styles.buttonPressed]}
                  onPress={handleRemoveCover}
                  disabled={uploadingCover}>
                  <Text style={styles.coverSecondaryButtonText}>Remove</Text>
                </AnimatedPressable>
              ) : null}
            </View>
          </View>
        </View>

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Note Type</Text>
            <Text style={styles.sectionAction}>Basic only</Text>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.templateRow}>
            {templates.map((template) => (
              <AnimatedPressable
                key={template.id}
                style={({ pressed }) => [
                  styles.templateCard,
                  noteType === template.id && styles.templateCardActive,
                  pressed && styles.buttonPressed,
                ]}
                onPress={() => setNoteType(template.id)}>
                <View style={[styles.templateIcon, { backgroundColor: template.background }]}>
                  <Ionicons name={template.icon} size={20} color={template.accent} />
                </View>
                <Text style={styles.templateTitle}>{template.title}</Text>
                <Text style={styles.templateSubtitle}>{template.subtitle}</Text>
              </AnimatedPressable>
            ))}
          </ScrollView>
        </View>

        <View style={styles.editorCard}>
          <View style={styles.editorHeader}>
            <View>
              <Text style={styles.editorTitle}>{builderMode === 'single' ? 'Current Note' : 'Bulk Add Notes'}</Text>
              <Text style={styles.editorCopy}>
                {builderMode === 'single'
                  ? 'Fill the fields and save them into this deck'
                  : 'Add many notes at once with separate front, back, and optional extra fields'}
              </Text>
            </View>
            <View style={styles.editorStep}>
              <Text style={styles.editorStepText}>{selectedTemplate.title}</Text>
            </View>
          </View>

          <View style={styles.modeSwitchRow}>
            <AnimatedPressable
              wrapperStyle={styles.modeSwitchWrap}
              style={({ pressed }) => [styles.modeSwitchButton, builderMode === 'single' && styles.modeSwitchButtonActive, pressed && styles.buttonPressed]}
              onPress={() => setBuilderMode('single')}>
              <Text style={[styles.modeSwitchText, builderMode === 'single' && styles.modeSwitchTextActive]}>Single</Text>
            </AnimatedPressable>
            <AnimatedPressable
              wrapperStyle={styles.modeSwitchWrap}
              style={({ pressed }) => [styles.modeSwitchButton, builderMode === 'bulk' && styles.modeSwitchButtonActive, pressed && styles.buttonPressed]}
              onPress={() => setBuilderMode('bulk')}>
              <Text style={[styles.modeSwitchText, builderMode === 'bulk' && styles.modeSwitchTextActive]}>Bulk</Text>
            </AnimatedPressable>
          </View>

          {builderMode === 'single' ? (
            <>
              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Front</Text>
                <TextInput
                  style={[styles.fieldInput, styles.fieldInputLarge]}
                  multiline
                  placeholder="Type the prompt or term shown on the front side"
                  placeholderTextColor="#8CA2BE"
                  value={front}
                  onChangeText={setFront}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Back</Text>
                <TextInput
                  style={[styles.fieldInput, styles.fieldInputLarge]}
                  multiline
                  placeholder="Type the answer, translation, or explanation"
                  placeholderTextColor="#8CA2BE"
                  value={back}
                  onChangeText={setBack}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={styles.fieldLabel}>Extra</Text>
                <TextInput
                  style={styles.fieldInput}
                  multiline
                  placeholder="Optional example, pronunciation, mnemonic, or source"
                  placeholderTextColor="#8CA2BE"
                  value={extra}
                  onChangeText={setExtra}
                />
              </View>
            </>
          ) : (
            <>
              <View style={styles.bulkStack}>
                {bulkRows.map((row) => (
                  <View key={row.id} style={styles.bulkRowCard}>
                    <View style={styles.bulkRowHeader}>
                      <Text style={styles.bulkRowTitle}>Note {row.labelNumber}</Text>
                      <AnimatedPressable
                        style={({ pressed }) => [styles.bulkRowDelete, pressed && styles.buttonPressed]}
                        onPress={() => removeBulkRow(row.id)}>
                        <Ionicons name="trash-outline" size={16} color="#B42318" />
                      </AnimatedPressable>
                    </View>

                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Front</Text>
                      <TextInput
                        style={styles.bulkInput}
                        placeholder="Prompt or term"
                        placeholderTextColor="#8CA2BE"
                        value={row.front}
                        onChangeText={(value) => updateBulkRow(row.id, 'front', value)}
                      />
                    </View>

                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Back</Text>
                      <TextInput
                        style={styles.bulkInput}
                        placeholder="Answer or meaning"
                        placeholderTextColor="#8CA2BE"
                        value={row.back}
                        onChangeText={(value) => updateBulkRow(row.id, 'back', value)}
                      />
                    </View>

                    <View style={styles.fieldGroup}>
                      <Text style={styles.fieldLabel}>Extra</Text>
                      <TextInput
                        style={[styles.bulkInput, styles.bulkInputExtra]}
                        multiline
                        placeholder="Optional note or example"
                        placeholderTextColor="#8CA2BE"
                        value={row.extra}
                        onChangeText={(value) => updateBulkRow(row.id, 'extra', value)}
                      />
                    </View>
                  </View>
                ))}
              </View>

              <AnimatedPressable
                style={({ pressed }) => [styles.addRowButton, pressed && styles.buttonPressed]}
                onPress={appendBulkRow}>
                <Ionicons name="add-circle-outline" size={18} color="#0A4D8C" />
                <Text style={styles.addRowText}>Add another row</Text>
              </AnimatedPressable>

              <View style={styles.bulkSummaryRow}>
                <View style={styles.bulkSummaryPill}>
                  <Ionicons name="layers-outline" size={14} color="#0A4D8C" />
                  <Text style={styles.bulkSummaryText}>{validBulkNotes.length} valid notes</Text>
                </View>
                <View style={styles.bulkSummaryPill}>
                  <Ionicons name="copy-outline" size={14} color="#0A4D8C" />
                  <Text style={styles.bulkSummaryText}>{validBulkNotes.length * generatedCardCount} cards</Text>
                </View>
              </View>
            </>
          )}

          <View style={styles.editorActions}>
            <AnimatedPressable
              wrapperStyle={styles.editorActionWrap}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.buttonPressed]}
              onPress={() => {
                if (builderMode === 'single') {
                  setFront('');
                  setBack('');
                  setExtra('');
                  return;
                }

                bulkRowCounter.current = 4;
                setBulkRows([createEmptyBulkRow(1), createEmptyBulkRow(2), createEmptyBulkRow(3)]);
              }}>
              <Text style={styles.secondaryButtonText}>{builderMode === 'single' ? 'Clear Fields' : 'Clear Rows'}</Text>
            </AnimatedPressable>
            <AnimatedPressable
              wrapperStyle={styles.editorActionWrap}
              style={({ pressed }) => [
                styles.primaryButton,
                (savingNote || !isConfigured) && styles.disabledButton,
                pressed && styles.buttonPressed,
              ]}
              onPress={builderMode === 'single' ? handleAddNote : handleAddBulkNotes}
              disabled={savingNote || !isConfigured}>
              <Text style={styles.primaryButtonText}>
                {savingNote ? 'Saving...' : builderMode === 'single' ? 'Add Note' : `Add ${validBulkNotes.length || ''} Notes`}
              </Text>
            </AnimatedPressable>
          </View>
        </View>

        <View style={styles.previewCard}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Card Preview</Text>
            <Text style={styles.sectionAction}>Live preview</Text>
          </View>

          <View style={styles.previewSurface}>
            <Text style={styles.previewFaceLabel}>Front</Text>
            <Text style={styles.previewPrompt}>{front.trim() || 'Front preview'}</Text>
            <View style={styles.previewDivider} />
            <Text style={styles.previewHint}>
              {noteType === 'reverse'
                ? 'Reverse note type will also generate a second card using the back as the prompt.'
                : noteType === 'cloze'
                  ? 'Cloze notes work best when the front contains a sentence with the key phrase hidden.'
                  : 'Basic note type generates one straightforward front-to-back card.'}
            </Text>
          </View>

          <View style={styles.previewMetaRow}>
            <View style={styles.previewMetaPill}>
              <Ionicons name="copy-outline" size={14} color="#0A4D8C" />
              <Text style={styles.previewMetaText}>{generatedCardCount} cards generated</Text>
            </View>
            <View style={styles.previewMetaPill}>
              <Ionicons name="document-text-outline" size={14} color="#0A4D8C" />
              <Text style={styles.previewMetaText}>{selectedTemplate.title}</Text>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#F4F8FC',
  },
  content: {
    flex: 1,
  },
  contentContainer: {
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 28,
    gap: 22,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  headerCopy: {
    flex: 1,
  },
  headerEyebrow: {
    fontSize: 12,
    letterSpacing: 1.8,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
    color: '#6B87A8',
  },
  headerTitle: {
    marginTop: 2,
    fontSize: 24,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  saveChip: {
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 9,
    backgroundColor: '#EAF5FF',
  },
  saveChipText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  heroCard: {
    borderRadius: 30,
    padding: 22,
    backgroundColor: '#5AA9FF',
  },
  heroTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#E8F4FF',
  },
  heroBadgeText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  heroMeta: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#EAF5FF',
  },
  heroTitle: {
    marginTop: 18,
    fontSize: 30,
    lineHeight: 36,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  heroCopy: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 22,
    fontFamily: Typography.rounded,
    color: '#EEF7FF',
  },
  deckForm: {
    gap: 14,
    marginTop: 22,
  },
  heroFieldLabel: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#EAF5FF',
  },
  heroInput: {
    minHeight: 54,
    marginTop: 8,
    borderRadius: 18,
    paddingHorizontal: 16,
    backgroundColor: 'rgba(255,255,255,0.18)',
    fontSize: 15,
    fontFamily: Typography.rounded,
    color: '#FFFFFF',
  },
  heroTextarea: {
    minHeight: 84,
    marginTop: 8,
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: 'rgba(255,255,255,0.18)',
    fontSize: 15,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#FFFFFF',
    textAlignVertical: 'top',
  },
  deckSetupRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 22,
  },
  setupBox: {
    flex: 1,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 16,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  setupBoxLarge: {
    flex: 1.2,
  },
  setupLabel: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#DFF1FF',
    textTransform: 'uppercase',
    letterSpacing: 1.1,
  },
  setupValue: {
    marginTop: 8,
    fontSize: 17,
    lineHeight: 22,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  setupHint: {
    marginTop: 5,
    fontSize: 12,
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
  },
  coverPanel: {
    marginTop: 18,
    borderRadius: 22,
    padding: 16,
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  coverHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  coverTitle: {
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  coverCopy: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#EAF5FF',
    maxWidth: 230,
  },
  coverStatusPill: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  coverStatusText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  coverPreview: {
    width: '100%',
    height: 180,
    borderRadius: 20,
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  coverEmptyState: {
    height: 180,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
  },
  coverEmptyText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#EAF5FF',
  },
  coverActions: {
    flexDirection: 'row',
    gap: 10,
  },
  coverActionWrap: {
    flex: 1,
  },
  coverPrimaryButton: {
    minHeight: 48,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EAF5FF',
  },
  coverPrimaryButtonText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  coverSecondaryButton: {
    minHeight: 48,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(11,36,71,0.28)',
  },
  coverSecondaryButtonText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  section: {
    gap: 14,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionTitle: {
    fontSize: 22,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  sectionAction: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#4D7FB8',
  },
  templateRow: {
    gap: 12,
    paddingRight: 4,
  },
  templateCard: {
    width: 154,
    borderRadius: 24,
    padding: 16,
    backgroundColor: '#FFFFFF',
  },
  templateCardActive: {
    borderWidth: 2,
    borderColor: '#5AA9FF',
  },
  templateIcon: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  templateTitle: {
    marginTop: 14,
    fontSize: 16,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  templateSubtitle: {
    marginTop: 6,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#6F8CAB',
  },
  editorCard: {
    borderRadius: 28,
    padding: 18,
    backgroundColor: '#FFFFFF',
    gap: 16,
  },
  editorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editorTitle: {
    fontSize: 24,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  editorCopy: {
    marginTop: 4,
    fontSize: 13,
    fontFamily: Typography.rounded,
    color: '#6B87A8',
  },
  editorStep: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#EEF6FF',
  },
  editorStepText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  modeSwitchRow: {
    flexDirection: 'row',
    gap: 10,
  },
  modeSwitchWrap: {
    flex: 1,
  },
  modeSwitchButton: {
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    backgroundColor: '#F4F8FC',
  },
  modeSwitchButtonActive: {
    backgroundColor: '#EAF5FF',
    borderWidth: 1,
    borderColor: '#B9DAFF',
  },
  modeSwitchText: {
    fontSize: 13,
    fontFamily: Typography.roundedBold,
    color: '#6B87A8',
  },
  modeSwitchTextActive: {
    color: '#0A4D8C',
  },
  fieldGroup: {
    gap: 8,
  },
  fieldLabel: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  fieldInput: {
    minHeight: 94,
    borderRadius: 22,
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: '#F4F8FC',
    fontSize: 15,
    lineHeight: 22,
    fontFamily: Typography.rounded,
    color: '#17385E',
    textAlignVertical: 'top',
  },
  fieldInputLarge: {
    minHeight: 118,
  },
  bulkStack: {
    gap: 12,
  },
  bulkRowCard: {
    borderRadius: 22,
    padding: 16,
    gap: 12,
    backgroundColor: '#F4F8FC',
  },
  bulkRowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bulkRowTitle: {
    fontSize: 15,
    fontFamily: Typography.roundedBold,
    color: '#17385E',
  },
  bulkRowDelete: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
  },
  bulkInput: {
    minHeight: 52,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 14,
    backgroundColor: '#FFFFFF',
    fontSize: 14,
    lineHeight: 21,
    fontFamily: Typography.rounded,
    color: '#17385E',
  },
  bulkInputExtra: {
    minHeight: 86,
    textAlignVertical: 'top',
  },
  addRowButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 20,
    paddingVertical: 14,
    backgroundColor: '#EAF5FF',
  },
  addRowText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  bulkSummaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  bulkSummaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#EEF6FF',
  },
  bulkSummaryText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  editorActions: {
    flexDirection: 'row',
    gap: 12,
    paddingTop: 4,
  },
  editorActionWrap: {
    flex: 1,
  },
  primaryButton: {
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    backgroundColor: '#0B2447',
  },
  primaryButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#FFFFFF',
  },
  secondaryButton: {
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    backgroundColor: '#EAF5FF',
  },
  secondaryButtonText: {
    fontSize: 14,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  previewCard: {
    borderRadius: 28,
    padding: 18,
    backgroundColor: '#FFFFFF',
    gap: 14,
  },
  previewSurface: {
    borderRadius: 24,
    paddingHorizontal: 18,
    paddingVertical: 22,
    backgroundColor: '#F8FBFF',
    borderWidth: 1,
    borderColor: '#DDEBFB',
  },
  previewFaceLabel: {
    fontSize: 12,
    letterSpacing: 1.4,
    textTransform: 'uppercase',
    fontFamily: Typography.roundedBold,
    color: '#6D88A7',
  },
  previewPrompt: {
    marginTop: 18,
    fontSize: 31,
    lineHeight: 38,
    fontFamily: Typography.roundedBold,
    color: '#0B2447',
  },
  previewDivider: {
    height: 1,
    marginTop: 18,
    backgroundColor: '#D9E8F8',
  },
  previewHint: {
    marginTop: 14,
    fontSize: 13,
    lineHeight: 19,
    fontFamily: Typography.rounded,
    color: '#5C7898',
  },
  previewMetaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  previewMetaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#EEF6FF',
  },
  previewMetaText: {
    fontSize: 12,
    fontFamily: Typography.roundedBold,
    color: '#0A4D8C',
  },
  disabledButton: {
    opacity: 0.55,
  },
  buttonPressed: {
    opacity: 0.9,
  },
});
