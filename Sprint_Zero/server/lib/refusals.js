// The fixed list of photo refusal reasons (docs/api-contract.md). The customer sees this
// wording and tip, never anything a model wrote.
const { ApiError } = require('./errors');

const REASONS = {
  invalid_file_type: ['Please upload a JPG, PNG, WEBP or HEIC photo.', "Most phone photos work. Screenshots and PDFs of photos don't."],
  file_too_large: ['Photo must be under 15 MB.', 'Try exporting the photo at a smaller size.'],
  unreadable_image: ["We couldn't open this photo.", 'Try exporting it as a JPEG and uploading that.'],
  image_too_small: ['This photo is too small.', 'Use a photo at least 512 pixels on its shortest side, ideally the original from your camera.'],
  no_dog: ["We couldn't find a dog in this photo.", 'Choose a photo where your dog is the main subject.'],
  not_a_dog: ['This looks like a different animal.', 'PetArt makes portraits of dogs only for now.'],
  multiple_dogs: ["There's more than one dog in this photo.", 'Choose a photo of just this dog, or crop the others out first.'],
  not_a_photo: ['This looks like a drawing, painting, toy or statue.', 'Use a real photo of your dog, taken with a camera or phone.'],
  photo_of_screen: ['This looks like a photo of a screen, a printed picture or a web page.', 'Use the original photo from your camera roll.'],
  face_not_visible: ["We can't see your dog's face clearly.", 'Use a photo where your dog faces the camera, with both eyes and the nose visible.'],
  dog_too_small: ['Your dog is too small in this photo.', "Use a closer photo, or crop it so your dog's head fills more of the frame."],
  too_blurry: ['This photo is too blurry.', "Use a sharp photo. Tap on your dog's eyes to focus before taking it."],
  too_dark: ['This photo is too dark.', 'Use a photo taken in daylight or a bright room.'],
  contains_instructions: ["This photo contains written instructions, so we can't use it.", 'Use a plain photo of your dog without added text.'],
  inappropriate: ["This photo can't be used.", 'Please choose a different photo of your dog.'],
  unclear_photo: ["We couldn't use this photo.", "Try a clear, close, well-lit photo of your dog's face."],
};

// The codes the vision model may pick (everything except the file checks and the fallback).
const MODEL_REASONS = [
  'no_dog', 'not_a_dog', 'multiple_dogs', 'not_a_photo', 'photo_of_screen', 'face_not_visible',
  'dog_too_small', 'too_blurry', 'too_dark', 'contains_instructions', 'inappropriate',
];

// 413 only for file_too_large; every other refusal is 422.
function refusal(reason) {
  const [message, tip] = REASONS[reason] || REASONS.unclear_photo;
  const code = REASONS[reason] ? reason : 'unclear_photo';
  return new ApiError(code === 'file_too_large' ? 413 : 422, 'photo_refused', message, { reason: code, tip });
}

module.exports = { REASONS, MODEL_REASONS, refusal };
