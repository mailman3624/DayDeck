# DayDeck Demo Script ภาษาไทย

## 1. ฟีเจอร์ที่ทำได้จริงตอนนี้

- ระบบสมัครสมาชิกและเข้าสู่ระบบเชื่อมกับ Firebase Auth แล้ว รองรับหน้า Welcome, Register, Login, Sign Out และการป้องกันหน้าแท็บสำหรับผู้ที่ยังไม่ล็อกอิน
- ระบบผู้ใช้แยกข้อมูลระหว่าง Firebase Auth กับ Firestore แล้ว โดยมี `users/{uid}` สำหรับเก็บ `role` และ `sellerStatus`
- หน้า Home ดึงข้อมูลจริงจาก Firestore แล้วในส่วน `owned decks`, `cards built`, `due today` และ `review due today`
- หน้า Home และ MyDeck มี auto refresh ทุก 30 วินาทีขณะเปิดหน้าอยู่ เพื่อให้การ์ดที่ครบเวลา due แสดงขึ้นมาเอง
- หน้า MyDeck ดึง deck จริงของผู้ใช้จาก Firestore และรองรับ `continue review`, `edit deck`, `ลบ deck` และแสดง due count จริง
- หน้า Create แท็บหลักดึง draft จริงจาก Firestore แล้ว ไม่ได้ใช้ mock ในส่วน `continue editing` และ `hero stats` แล้ว
- หน้า Create Deck รองรับการสร้าง deck draft จริงบน Firestore
- รองรับการเพิ่ม note แบบทีละใบ โดยมี `Front`, `Back`, `Extra`, เลือก note type และมี preview
- รองรับการเพิ่ม note แบบหลายใบในครั้งเดียวด้วยโหมด `Bulk` ที่ออกแบบให้กรอกหลายแถวบนมือถือได้ง่าย
- เปิด deck เดิมกลับมาแก้ต่อได้ โดย preload `deck name`, `description` และ `note type`
- หน้า Study ใช้ note จริงจาก Firestore ไม่ได้ใช้ mock card แล้ว
- ระบบ spaced repetition ระดับ MVP ทำงานแล้ว โดย `Again = 1 นาที`, `Hard = 10 นาที`, `Good = 1 วัน`, `Easy = 4 วัน`
- คิวการเรียนจัดลำดับแบบ `learning` ก่อน `review` และ `review` ก่อน `new` พร้อมมีการสลับเล็กน้อยเพื่อไม่ให้ลำดับแข็งเกินไป
- หน้า Profile ถูกออกแบบใหม่และแสดงข้อมูลจริง เช่น ชื่อ, อีเมล, role, seller status, วิธี sign in และ sign out

## 2. ส่วนที่ยังไม่เสร็จเต็มหรือยังเป็น placeholder

- หน้า Dashboard ยังเป็น placeholder
- หน้า Menu ยังเป็น placeholder
- Seller verification ตอนนี้มีเฉพาะ status และ UI ยังไม่ได้ต่อ flow onboarding และ admin approval เต็มระบบ
- Marketplace บนหน้า Home เช่น popular decks, recommended decks, categories และ flash sale ยังเป็นข้อมูล static บางส่วน
- ยังไม่รองรับ import ไฟล์ CSV จริง ตอนนี้รองรับ single add และ bulk add แบบหลายแถว
- ยังไม่มีระบบอัปโหลดรูปโปรไฟล์
- ยังไม่มี forgot password flow
- Scheduling ยังเป็น MVP ไม่ใช่ Anki เต็มระบบหรือ FSRS เต็มรูปแบบ

## 3. ลำดับ demo ที่แนะนำ

- เริ่มจาก splash หรือ welcome screen แล้วอธิบายว่า DayDeck เป็นแอปสร้างและทบทวน flashcard
- แสดงหน้า register หรือ login และอธิบายว่าเชื่อม Firebase Auth แล้ว
- เข้าสู่หน้า Home และชี้ให้เห็นว่าค่าสถิติบางส่วนเป็นข้อมูลจริงจาก Firestore
- เปิดหน้า MyDeck เพื่อแสดง deck จริงของผู้ใช้
- เปิด deck เดิมไปแก้ต่อในหน้า Create Deck
- แสดงการตั้งชื่อ deck, description, note type, การเพิ่ม note ทีละใบ และ preview
- สลับไปโหมด Bulk เพื่อโชว์ว่าบนมือถือสามารถเพิ่มหลาย note ได้ในครั้งเดียว
- บันทึก note แล้วกลับไปหน้า MyDeck
- เปิดหน้า Study เพื่อแสดงว่าใช้ note จริงและมี `Again`, `Hard`, `Good`, `Easy`
- อธิบายว่าการให้คะแนนจะเขียน review timing กลับไปที่ Firestore จริง
- กลับไปหน้า Home หรือ MyDeck เพื่อโชว์ว่า due count เปลี่ยนตามข้อมูลจริง
- ปิดท้ายที่หน้า Profile เพื่อโชว์ account info และ seller status

## 4. สคริปต์พูดนำเสนอ

สวัสดีครับ วันนี้ผมจะพา demo โปรเจกต์ DayDeck ซึ่งเป็นแอป flashcard สำหรับสร้าง deck และทบทวนความจำ โดยพัฒนาด้วย Expo React Native และเชื่อมกับ Firebase ทั้งฝั่ง authentication และ database ครับ

เริ่มจากส่วนแรก คือระบบผู้ใช้ ตอนนี้เรามีหน้า Welcome, Register และ Login ที่ใช้งานได้จริง โดยเชื่อมกับ Firebase Auth แล้ว เมื่อผู้ใช้สมัครสมาชิก ระบบจะสร้าง user profile แยกใน Firestore เพิ่มเติม เพื่อเก็บข้อมูลที่เกี่ยวกับระบบของแอป เช่น role และ seller status ครับ

หลังจากเข้าสู่ระบบแล้ว ผู้ใช้จะเข้ามาที่หน้า Home ซึ่งตอนนี้ไม่ได้เป็นแค่หน้าตัวอย่างแล้ว แต่มีการดึงข้อมูลจริงจาก Firestore เช่น จำนวน deck ที่ผู้ใช้มี จำนวนการ์ดทั้งหมด และจำนวนการ์ดที่ถึงกำหนดทบทวนในวันนี้

ต่อมาที่หน้า MyDeck หน้านี้ใช้สำหรับจัดการ deck ที่ผู้ใช้สร้างไว้แล้ว เราสามารถเห็นรายการ deck จริง เปิดไปเรียนต่อ เปิดไปแก้ไข หรือจะลบ deck ก็ได้ ตอนนี้หน้า MyDeck กับ Home มี auto refresh ทุก 30 วินาทีด้วย ดังนั้นถ้าการ์ดใบไหนครบเวลา due ขึ้นมา มันจะโผล่เองโดยไม่ต้องกด refresh ครับ

ในส่วนของการสร้าง deck เรามีหน้า Create และหน้า Create Deck โดยหน้า Create ตอนนี้เชื่อมกับข้อมูลจริงแล้ว สามารถเห็น draft deck จริงและกดเข้าไปแก้ต่อได้ ส่วนหน้า Create Deck รองรับทั้งการสร้าง deck draft, การเพิ่ม note ทีละใบ และการเพิ่มหลายใบพร้อมกันผ่านโหมด Bulk

จุดที่สำคัญคือโหมด Bulk เดิมอาจพิมพ์ยากบนมือถือ ผมเลยปรับให้เป็นฟอร์มหลายแถว โดยแต่ละแถวมี Front, Back และ Extra ทำให้ผู้ใช้เพิ่มหลาย note ได้ง่ายขึ้นบนจอมือถือ

เมื่อมี note แล้ว เราสามารถเข้าไปที่หน้า Study ได้ ตอนนี้หน้านี้ใช้ข้อมูลจริงจาก Firestore ไม่ได้ใช้ mock card แล้ว และมี logic spaced repetition ระดับ MVP โดยใช้ปุ่ม Again, Hard, Good และ Easy เพื่อกำหนดเวลาทบทวนครั้งถัดไป เช่น 1 นาที, 10 นาที, 1 วัน และ 4 วัน

ตัวคิวการเรียนก็ไม่ได้สุ่มแบบไม่มีหลัก แต่จัดลำดับโดยให้ learning มาก่อน review และ review มาก่อน new ตาม logic ที่เหมาะกับระบบ spaced repetition ครับ

สุดท้ายหน้า Profile ตอนนี้ถูกออกแบบใหม่และแสดงข้อมูลจริงของผู้ใช้ เช่น ชื่อ อีเมล role seller status และวิธีการ sign in พร้อมปุ่ม sign out

ดังนั้นถ้าสรุปภาพรวม ตอนนี้ DayDeck มี core flow ที่ใช้งานได้จริงแล้ว ตั้งแต่การสมัครสมาชิก เข้าระบบ สร้าง deck เพิ่ม note แก้ deck เรียนจาก note จริง และเก็บสถานะการ review กลับเข้า Firebase ครับ

## 5. ถ้ามีคนถามว่ายังไม่เสร็จอะไรบ้าง ให้ตอบได้แบบนี้

- Core learning loop ใช้งานได้แล้ว ส่วน marketplace และ seller flow เต็มระบบเป็นเฟสถัดไป
- Spaced repetition ตอนนี้ทำถึงระดับ MVP แล้ว และสามารถพัฒนาไปสู่ scheduler ที่ลึกขึ้นแบบ Anki หรือ FSRS ได้
- ตอนนี้ auth, deck, note, due count และ study flow ใช้ข้อมูลจริงจาก Firebase แล้ว
- บางหน้าที่ยังเป็น placeholder เช่น Dashboard หรือ Menu ถูกเว้นไว้สำหรับขยายระบบในเฟสถัดไป
